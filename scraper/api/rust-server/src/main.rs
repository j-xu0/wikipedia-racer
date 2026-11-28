use axum::{
    extract::{Query, State},
    http::{header::RETRY_AFTER, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Json, Response},
    routing::get,
    Router,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Instant;
use scraper::{Html, Selector};
use tower_http::cors::CorsLayer;
use ahash::AHashSet;
use tokio::sync::Semaphore;

#[derive(Clone)]
struct AppState {
    client: reqwest::Client,
    wiki_api_url: String,
    link_selector: Selector,
    // Semaphore to limit concurrent HTTP requests to prevent file descriptor exhaustion
    request_semaphore: Arc<Semaphore>,
}

struct ApiError(StatusCode, HeaderMap, String);

impl From<(StatusCode, String)> for ApiError {
    fn from((status, message): (StatusCode, String)) -> Self {
        Self(status, HeaderMap::new(), message)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, self.1, self.2).into_response()
    }
}

fn rate_limit_error(response: &reqwest::Response) -> ApiError {
    let mut headers = HeaderMap::new();
    if let Some(value) = response.headers().get(reqwest::header::RETRY_AFTER) {
        if let Ok(value) = HeaderValue::from_bytes(value.as_bytes()) {
            headers.insert(RETRY_AFTER, value);
        }
    }
    ApiError(
        StatusCode::TOO_MANY_REQUESTS,
        headers,
        "Wikipedia rate limit exceeded".into(),
    )
}

#[derive(Debug, Deserialize)]
struct PageQuery {
    page: String,
}

#[derive(Debug, Serialize)]
struct WikiResponse {
    title: String,
    redirects: Vec<WikiRedirect>,
    outlinks: Vec<String>,
    revision_id: Option<u64>,
}

#[derive(Debug, Serialize)]
struct TitleResponse {
    title: String,
    redirects: Vec<WikiRedirect>,
}

#[derive(Debug, Serialize, Deserialize)]
struct WikiRedirect {
    from: String,
    to: String,
}

#[derive(Debug, Deserialize)]
struct WikiApiResponse {
    parse: WikiParseData,
}

#[derive(Debug, Deserialize)]
struct WikiParseData {
    title: String,
    text: String,
    revid: Option<u64>,
    redirects: Option<Vec<WikiRedirect>>,
}

#[derive(Debug, Deserialize)]
struct WikiError {
    error: WikiErrorDetails,
}

#[derive(Debug, Deserialize)]
struct WikiErrorDetails {
    code: String,
    #[allow(dead_code)]
    info: String,
}

async fn get_links(
    State(state): State<AppState>,
    Query(params): Query<PageQuery>,
) -> Result<Json<WikiResponse>, ApiError> {
    let total_start = Instant::now();
    
    if params.page.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Page parameter is required".to_string()).into());
    }

    // Fetch Wikipedia page data for links extraction
    let url = format!(
        "{}?format=json&action=parse&page={}&prop=text%7Crevid&redirects=1&formatversion=2",
        state.wiki_api_url,
        urlencoding::encode(&params.page)
    );
    
    // Acquire semaphore permit to limit concurrent requests
    let _permit = state.request_semaphore.acquire().await
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Failed to acquire request permit".to_string()))?;
    
    let response = state.client
        .get(&url)
        .send()
        .await
        .map_err(|e| {
            let error_msg = e.to_string();
            eprintln!("[get_links] HTTP request failed for page '{}': {}", params.page, e);
            
            // Special handling for different error types
            if error_msg.contains("Too many open files") || error_msg.contains("os error 24") {
                eprintln!("[get_links] WARNING: System has reached file descriptor limit. Consider reducing concurrent requests or increasing ulimit.");
                (StatusCode::SERVICE_UNAVAILABLE, "Server temporarily overloaded. Please try again later.".to_string())
            } else if error_msg.contains("dns error") || error_msg.contains("os error 22") {
                eprintln!("[get_links] WARNING: DNS resolution failed. This might be a temporary network issue.");
                (StatusCode::BAD_GATEWAY, "DNS resolution failed. Please try again later.".to_string())
            } else if error_msg.contains("timeout") {
                eprintln!("[get_links] WARNING: Request timed out.");
                (StatusCode::GATEWAY_TIMEOUT, "Request timed out. Please try again.".to_string())
            } else {
                (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to fetch data: {}", e))
            }
        })?;

    // Check if response is successful
    if !response.status().is_success() {
        let status = response.status();
        let status_code = status.as_u16();
        eprintln!("[get_links] Wikipedia API returned {} for page '{}'. Headers: {:?}", status, params.page, response.headers());
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            return Err(rate_limit_error(&response));
        }
        if status_code == 403 {
            return Err((StatusCode::FORBIDDEN, "Wikipedia access forbidden - likely rate limiting or missing User-Agent".to_string()).into());
        }
        return Err((StatusCode::INTERNAL_SERVER_ERROR, format!("Wikipedia API error {}: Check rate limits", status_code)).into());
    }

    let response_text = response
        .text()
        .await
        .map_err(|e| {
            eprintln!("[get_links] Failed to read response text for page '{}': {}", params.page, e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to read response: {}", e))
        })?;

    // Try to parse as error first
    if let Ok(error_response) = serde_json::from_str::<WikiError>(&response_text) {
        eprintln!("[get_links] Wikipedia API error for page '{}': {} - {}", params.page, error_response.error.code, error_response.error.info);
        if error_response.error.code == "missingtitle" {
            return Err((StatusCode::NOT_FOUND, response_text).into());
        }
        return Err((StatusCode::INTERNAL_SERVER_ERROR, response_text).into());
    }

    // Parse as successful response
    let wiki_response: WikiApiResponse = serde_json::from_str(&response_text)
        .map_err(|e| {
            eprintln!("[get_links] Failed to parse Wikipedia response for page '{}': {}", params.page, e);
            eprintln!("[get_links] Response text (first 500 chars): {}", 
                if response_text.len() > 500 { &response_text[..500] } else { &response_text });
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to parse Wikipedia response: {}", e))
        })?;

    // Parse HTML and extract links using pre-compiled selector
    let html = Html::parse_document(&wiki_response.parse.text);
    
    // Use faster hash set with pre-allocated capacity
    let mut links_set = AHashSet::with_capacity(1024);
    
    // Pre-allocate string buffer for link processing
    let mut link_buffer = String::with_capacity(256);
    
    for element in html.select(&state.link_selector) {
        if let Some(href) = element.value().attr("href") {
            if href.len() > 6
                && href.as_bytes().starts_with(b"/wiki/")
                && !href.contains("File:")
            {
                link_buffer.clear();
                let mut clean_href = href[6..].to_string();
                
                // Remove header jump (fragment after #)
                if let Some(hash_pos) = clean_href.find('#') {
                    clean_href = clean_href[..hash_pos].to_string();
                }
                
                // Skip if cleaned link matches the current page title (use resolved title for accuracy)
                if clean_href != wiki_response.parse.title {
                    link_buffer.push_str(&clean_href);
                    links_set.insert(link_buffer.clone());
                    
                    // Log skipped self-links for debugging
                    if clean_href == params.page {
                        // println!("[get_links] Skipped self-link: {} (matches requested page)", clean_href);
                    }
                }
            }
        }
    }
    
    let total_end = Instant::now();
    
    // println!(
    //     "tTotal: {}ms | count: {} | page: {}",
    //     total_end.duration_since(total_start).as_millis(),
    //     links_set.len(),
    //     params.page
    // );

    Ok(Json(WikiResponse {
        title: wiki_response.parse.title,
        redirects: wiki_response.parse.redirects.unwrap_or_default(),
        outlinks: links_set.into_iter().collect(),
        revision_id: wiki_response.parse.revid,
    }))
}

async fn get_title(
    State(state): State<AppState>,
    Query(params): Query<PageQuery>,
) -> Result<Json<TitleResponse>, ApiError> {
    if params.page.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Page parameter is required".to_string()).into());
    }

    // Fetch Wikipedia page data for title extraction
    let url = format!(
        "{}?format=json&action=parse&page={}&prop=text&redirects=1&formatversion=2",
        state.wiki_api_url,
        urlencoding::encode(&params.page)
    );
    
    // Acquire semaphore permit to limit concurrent requests
    let _permit = state.request_semaphore.acquire().await
        .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Failed to acquire request permit".to_string()))?;
    
    let response = state.client
        .get(&url)
        .send()
        .await
        .map_err(|e| {
            let error_msg = e.to_string();
            eprintln!("[get_title] HTTP request failed for page '{}': {}", params.page, e);
            
            // Special handling for different error types
            if error_msg.contains("Too many open files") || error_msg.contains("os error 24") {
                eprintln!("[get_title] WARNING: System has reached file descriptor limit. Consider reducing concurrent requests or increasing ulimit.");
                (StatusCode::SERVICE_UNAVAILABLE, "Server temporarily overloaded. Please try again later.".to_string())
            } else if error_msg.contains("dns error") || error_msg.contains("os error 22") {
                eprintln!("[get_title] WARNING: DNS resolution failed. This might be a temporary network issue.");
                (StatusCode::BAD_GATEWAY, "DNS resolution failed. Please try again later.".to_string())
            } else if error_msg.contains("timeout") {
                eprintln!("[get_title] WARNING: Request timed out.");
                (StatusCode::GATEWAY_TIMEOUT, "Request timed out. Please try again.".to_string())
            } else {
                (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to fetch data: {}", e))
            }
        })?;

    // Check if response is successful
    if !response.status().is_success() {
        let status = response.status();
        let status_code = status.as_u16();
        eprintln!("[get_title] Wikipedia API returned {} for page '{}'. Headers: {:?}", status, params.page, response.headers());
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            return Err(rate_limit_error(&response));
        }
        if status_code == 403 {
            return Err((StatusCode::FORBIDDEN, "Wikipedia access forbidden - likely rate limiting or missing User-Agent".to_string()).into());
        }
        return Err((StatusCode::INTERNAL_SERVER_ERROR, format!("Wikipedia API error {}: Check rate limits", status_code)).into());
    }

    let response_text = response
        .text()
        .await
        .map_err(|e| {
            eprintln!("[get_title] Failed to read response text for page '{}': {}", params.page, e);
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to read response: {}", e))
        })?;

    // Try to parse as error first
    if let Ok(error_response) = serde_json::from_str::<WikiError>(&response_text) {
        eprintln!("[get_title] Wikipedia API error for page '{}': {} - {}", params.page, error_response.error.code, error_response.error.info);
        if error_response.error.code == "missingtitle" {
            return Err((StatusCode::NOT_FOUND, response_text).into());
        }
        return Err((StatusCode::INTERNAL_SERVER_ERROR, response_text).into());
    }

    // Parse as successful response
    let wiki_response: WikiApiResponse = serde_json::from_str(&response_text)
        .map_err(|e| {
            eprintln!("[get_title] Failed to parse Wikipedia response for page '{}': {}", params.page, e);
            eprintln!("[get_title] Response text (first 500 chars): {}", 
                if response_text.len() > 500 { &response_text[..500] } else { &response_text });
            (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to parse Wikipedia response: {}", e))
        })?;

    Ok(Json(TitleResponse {
        title: wiki_response.parse.title,
        redirects: wiki_response.parse.redirects.unwrap_or_default(),
    }))
}

#[tokio::main]
async fn main() {
    // Create optimized HTTP client with proper headers to avoid Wikipedia 403 errors
    let client = reqwest::Client::builder()
        .pool_max_idle_per_host(10)  // Allow more idle connections per host
        .pool_idle_timeout(std::time::Duration::from_secs(90))  // Keep connections alive longer
        .timeout(std::time::Duration::from_secs(15))  // Reasonable timeout
        .tcp_keepalive(std::time::Duration::from_secs(75))
        .tcp_nodelay(true)
        .default_headers({
            let mut headers = reqwest::header::HeaderMap::new();
            headers.insert(reqwest::header::USER_AGENT, "Wikirace-solver-API/1.0".parse().unwrap());
            headers.insert(reqwest::header::ACCEPT, "application/json".parse().unwrap());
            headers
        })
        .build()
        .expect("Failed to create HTTP client");

    // Pre-compile CSS selector for better performance
    let link_selector = Selector::parse("a[href]").expect("Failed to parse CSS selector");

    // Create semaphore to limit concurrent HTTP requests (prevents "too many open files" and respects Wikipedia rate limits)
    // Use conservative limit of 5 concurrent requests to avoid 403 errors
    let request_semaphore = Arc::new(Semaphore::new(5));

    let state = AppState {
        client,
        wiki_api_url: "https://en.wikipedia.org/w/api.php".into(),
        link_selector,
        request_semaphore,
    };

    // Create the router with shared state
    let app = Router::new()
        .route("/", get(get_links))
        .route("/title", get(get_title))
        .layer(CorsLayer::permissive())
        .with_state(state);

    // Start the server
    let listener = tokio::net::TcpListener::bind("0.0.0.0:3000")
        .await
        .unwrap();
    
    println!("Server running on http://localhost:3000");
    
    axum::serve(listener, app)
        .await
        .unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn forwards_wikipedia_rate_limits_on_both_routes() {
        let upstream = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let wiki_api_url = format!("http://{}/", upstream.local_addr().unwrap());
        tokio::spawn(async move {
            let mock = Router::new().route("/", get(|Query(query): Query<PageQuery>| async move {
                let mut headers = HeaderMap::new();
                if query.page == "Limited" {
                    headers.insert(RETRY_AFTER, "1".parse().unwrap());
                }
                (StatusCode::TOO_MANY_REQUESTS, headers, "plain text")
            }));
            axum::serve(upstream, mock).await.unwrap();
        });

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let api_url = format!("http://{}", listener.local_addr().unwrap());
        let state = AppState {
            client: reqwest::Client::new(),
            wiki_api_url,
            link_selector: Selector::parse("a[href]").unwrap(),
            request_semaphore: Arc::new(Semaphore::new(5)),
        };
        tokio::spawn(async move {
            let api = Router::new()
                .route("/", get(get_links))
                .route("/title", get(get_title))
                .with_state(state);
            axum::serve(listener, api).await.unwrap();
        });

        for route in ["/", "/title"] {
            for (page, retry_after) in [("Limited", Some("1")), ("NoHeader", None)] {
                let response = reqwest::get(format!("{api_url}{route}?page={page}")).await.unwrap();
                assert_eq!(response.status(), reqwest::StatusCode::TOO_MANY_REQUESTS);
                let header = response.headers().get(reqwest::header::RETRY_AFTER);
                assert_eq!(header.map(|value| value.to_str().unwrap()), retry_after);
            }
        }
    }
}
