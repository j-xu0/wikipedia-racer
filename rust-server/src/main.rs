use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::Json,
    routing::get,
    Router,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::{Duration, Instant};
use scraper::{Html, Selector};
use tower_http::cors::CorsLayer;
use ahash::AHashSet;
use tokio::sync::{Semaphore, Mutex};
use tokio::time::{sleep, timeout};

// Simple token bucket rate limiter
struct TokenBucket {
    tokens: f64,
    max_tokens: f64,
    refill_rate: f64, // tokens per second
    last_refill: Instant,
}

impl TokenBucket {
    fn new(max_tokens: f64, refill_rate: f64) -> Self {
        Self {
            tokens: max_tokens,
            max_tokens,
            refill_rate,
            last_refill: Instant::now(),
        }
    }
    
    async fn acquire_token(&mut self) -> bool {
        // Refill tokens based on elapsed time
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_refill).as_secs_f64();
        self.tokens = (self.tokens + elapsed * self.refill_rate).min(self.max_tokens);
        self.last_refill = now;
        
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

#[derive(Clone)]
struct AppState {
    client: reqwest::Client,
    link_selector: Selector,
    // Reduced semaphore to limit concurrent HTTP requests and reduce 429 errors
    request_semaphore: Arc<Semaphore>,
    // Global rate limiter for Wikipedia API calls
    rate_limiter: Arc<Mutex<TokenBucket>>,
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

// Helper function to make Wikipedia API requests with retry logic and exponential backoff
async fn make_wikipedia_request(
    client: &reqwest::Client,
    url: &str,
    page: &str,
    max_retries: u32,
) -> Result<String, (StatusCode, String)> {
    let mut retry_count = 0;
    
    loop {
        let response = client
            .get(url)
            .send()
            .await
            .map_err(|e| {
                let error_msg = e.to_string();
                eprintln!("[make_wikipedia_request] HTTP request failed for page '{}' (attempt {}): {}", page, retry_count + 1, e);
                
                // Special handling for different error types
                if error_msg.contains("Too many open files") || error_msg.contains("os error 24") {
                    eprintln!("[make_wikipedia_request] WARNING: System has reached file descriptor limit. Consider reducing concurrent requests or increasing ulimit.");
                    (StatusCode::SERVICE_UNAVAILABLE, "Server temporarily overloaded. Please try again later.".to_string())
                } else if error_msg.contains("dns error") || error_msg.contains("os error 22") {
                    eprintln!("[make_wikipedia_request] WARNING: DNS resolution failed. This might be a temporary network issue.");
                    (StatusCode::BAD_GATEWAY, "DNS resolution failed. Please try again later.".to_string())
                } else if error_msg.contains("timeout") {
                    eprintln!("[make_wikipedia_request] WARNING: Request timed out.");
                    (StatusCode::GATEWAY_TIMEOUT, "Request timed out. Please try again.".to_string())
                } else {
                    (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to fetch data: {}", e))
                }
            })?;

        let status = response.status();
        
        // Handle rate limiting with exponential backoff (reduced delays due to timeout constraint)
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            if retry_count >= max_retries {
                eprintln!("[make_wikipedia_request] Max retries ({}) exceeded for page '{}' due to rate limiting", max_retries, page);
                return Err((StatusCode::TOO_MANY_REQUESTS, "Rate limited by Wikipedia API. Please try again later.".to_string()));
            }
            
            // Reduced exponential backoff: 1s, 2s, 4s (faster retries due to timeout constraint)
            let delay_seconds = 2_u64.pow(retry_count);
            eprintln!("[make_wikipedia_request] Rate limited for page '{}'. Retrying in {}s (attempt {}/{})", page, delay_seconds, retry_count + 1, max_retries + 1);
            sleep(Duration::from_secs(delay_seconds)).await;
            retry_count += 1;
            continue;
        }
        
        // Check if response is successful
        if !status.is_success() {
            eprintln!("[make_wikipedia_request] Wikipedia API returned {} for page '{}'", status, page);
            
            // Forward specific status codes instead of always returning 500
            match status {
                reqwest::StatusCode::NOT_FOUND => {
                    return Err((StatusCode::NOT_FOUND, format!("Wikipedia page not found: {}", page)));
                },
                reqwest::StatusCode::TOO_MANY_REQUESTS => {
                    // This should have been handled above, but just in case
                    return Err((StatusCode::TOO_MANY_REQUESTS, "Rate limited by Wikipedia API. Please try again later.".to_string()));
                },
                reqwest::StatusCode::BAD_REQUEST => {
                    return Err((StatusCode::BAD_REQUEST, format!("Bad request to Wikipedia API for page: {}", page)));
                },
                reqwest::StatusCode::FORBIDDEN => {
                    return Err((StatusCode::FORBIDDEN, "Access forbidden by Wikipedia API.".to_string()));
                },
                reqwest::StatusCode::SERVICE_UNAVAILABLE => {
                    return Err((StatusCode::SERVICE_UNAVAILABLE, "Wikipedia API temporarily unavailable.".to_string()));
                },
                reqwest::StatusCode::GATEWAY_TIMEOUT => {
                    return Err((StatusCode::GATEWAY_TIMEOUT, "Wikipedia API timeout.".to_string()));
                },
                _ => {
                    return Err((StatusCode::BAD_GATEWAY, format!("Wikipedia API error ({}): {}", status.as_u16(), status.canonical_reason().unwrap_or("Unknown error"))));
                }
            }
        }

        // Successfully got response
        let response_text = response
            .text()
            .await
            .map_err(|e| {
                eprintln!("[make_wikipedia_request] Failed to read response text for page '{}': {}", page, e);
                (StatusCode::INTERNAL_SERVER_ERROR, format!("Failed to read response: {}", e))
            })?;
            
        return Ok(response_text);
    }
}

async fn get_links(
    State(state): State<AppState>,
    Query(params): Query<PageQuery>,
) -> Result<Json<WikiResponse>, (StatusCode, String)> {
    // Wrap the entire request processing in a timeout (25 seconds to ensure we respond before client timeout)
    let result = timeout(Duration::from_secs(25), async {
        let total_start = Instant::now();
        
        if params.page.is_empty() {
            return Err((StatusCode::BAD_REQUEST, "Page parameter is required".to_string()));
        }

        // Fetch Wikipedia page data for links extraction
        let url = format!(
            "https://en.wikipedia.org/w/api.php?format=json&action=parse&page={}&prop=text&redirects=1&formatversion=2",
            urlencoding::encode(&params.page)
        );
        
        // Acquire semaphore permit to limit concurrent requests
        let _permit = state.request_semaphore.acquire().await
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Failed to acquire request permit".to_string()))?;
        
        // Wait for rate limiter token (max 10 requests per second)
        loop {
            let mut rate_limiter = state.rate_limiter.lock().await;
            if rate_limiter.acquire_token().await {
                break;
            }
            drop(rate_limiter); // Release the lock before sleeping
            sleep(Duration::from_millis(100)).await; // Wait 100ms and try again
        }
        
        // Use retry logic with exponential backoff (reduced retries due to timeout constraint)
        let response_text = make_wikipedia_request(&state.client, &url, &params.page, 2).await?;

        // Try to parse as error first
        if let Ok(error_response) = serde_json::from_str::<WikiError>(&response_text) {
            eprintln!("[get_links] Wikipedia API error for page '{}': {} - {}", params.page, error_response.error.code, error_response.error.info);
            if error_response.error.code == "missingtitle" {
                return Err((StatusCode::NOT_FOUND, response_text));
            }
            return Err((StatusCode::INTERNAL_SERVER_ERROR, response_text));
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
                    && !href.contains(':') 
                    && !href.contains('#') 
                {
                    link_buffer.clear();
                    link_buffer.push_str(&href[6..]);
                    links_set.insert(link_buffer.clone());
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
        }))
    }).await;

    match result {
        Ok(response) => response,
        Err(_) => {
            eprintln!("[get_links] Request timed out after 25 seconds for page '{}'", params.page);
            Err((StatusCode::GATEWAY_TIMEOUT, "Request processing timed out. Please try again with a simpler page.".to_string()))
        }
    }
}

async fn get_title(
    State(state): State<AppState>,
    Query(params): Query<PageQuery>,
) -> Result<Json<TitleResponse>, (StatusCode, String)> {
    // Wrap the entire request processing in a timeout (25 seconds to ensure we respond before client timeout)
    let result = timeout(Duration::from_secs(25), async {
        if params.page.is_empty() {
            return Err((StatusCode::BAD_REQUEST, "Page parameter is required".to_string()));
        }

        // Fetch Wikipedia page data for title extraction
        let url = format!(
            "https://en.wikipedia.org/w/api.php?format=json&action=parse&page={}&prop=text&redirects=1&formatversion=2",
            urlencoding::encode(&params.page)
        );
        
        // Acquire semaphore permit to limit concurrent requests
        let _permit = state.request_semaphore.acquire().await
            .map_err(|_| (StatusCode::INTERNAL_SERVER_ERROR, "Failed to acquire request permit".to_string()))?;
        
        // Wait for rate limiter token (max 10 requests per second)
        loop {
            let mut rate_limiter = state.rate_limiter.lock().await;
            if rate_limiter.acquire_token().await {
                break;
            }
            drop(rate_limiter); // Release the lock before sleeping
            sleep(Duration::from_millis(100)).await; // Wait 100ms and try again
        }
        
        // Use retry logic with exponential backoff (reduced retries due to timeout constraint)
        let response_text = make_wikipedia_request(&state.client, &url, &params.page, 2).await?;

        // Try to parse as error first
        if let Ok(error_response) = serde_json::from_str::<WikiError>(&response_text) {
            eprintln!("[get_title] Wikipedia API error for page '{}': {} - {}", params.page, error_response.error.code, error_response.error.info);
            if error_response.error.code == "missingtitle" {
                return Err((StatusCode::NOT_FOUND, response_text));
            }
            return Err((StatusCode::INTERNAL_SERVER_ERROR, response_text));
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
    }).await;

    match result {
        Ok(response) => response,
        Err(_) => {
            eprintln!("[get_title] Request timed out after 25 seconds for page '{}'", params.page);
            Err((StatusCode::GATEWAY_TIMEOUT, "Request processing timed out. Please try again with a simpler page.".to_string()))
        }
    }
}

#[tokio::main]
async fn main() {
    // Create optimized HTTP client with aggressive timeouts to fit within 30s client timeout
    let client = reqwest::Client::builder()
        .pool_max_idle_per_host(5)  // Reduced from 10 to be more conservative
        .pool_idle_timeout(Duration::from_secs(30))  // Shorter timeout to free up connections
        .timeout(Duration::from_secs(15))  // Reduced from 30s to allow time for retries within 25s limit
        .tcp_keepalive(Duration::from_secs(60))
        .tcp_nodelay(true)
        .user_agent("WikiMapAPI/1.0 (Respectful bot; contact@example.com)") // Identify your bot
        .build()
        .expect("Failed to create HTTP client");

    // Pre-compile CSS selector for better performance
    let link_selector = Selector::parse("a[href]").expect("Failed to parse CSS selector");

    // Significantly reduce concurrent requests to avoid 429 errors
    // Wikipedia typically allows 100 req/s for anonymous users, but being very conservative
    let request_semaphore = Arc::new(Semaphore::new(5)); // Further reduced from 10 to 5

    // Create rate limiter: 10 tokens max, refill at 10 tokens per second (10 req/s)
    let rate_limiter = Arc::new(Mutex::new(TokenBucket::new(10.0, 10.0)));

    let state = AppState {
        client,
        link_selector,
        request_semaphore,
        rate_limiter,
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
