# Rust Wikipedia Link Extractor Server

A high-performance Rust web server that extracts Wikipedia links from articles, equivalent to the Bun TypeScript implementation.

## Features

- **GET /**: Extract all outbound Wikipedia links from a given page
- **GET /title**: Get the title and redirects of a Wikipedia page
- Built with Axum web framework for high performance
- HTML parsing with the `scraper` crate
- Comprehensive error handling
- Performance timing and logging

## API Endpoints

### GET /
Extracts all Wikipedia links from a given page.

**Query Parameters:**
- `page` (required): The Wikipedia page title to analyze

**Response:**
```json
{
  "title": "Page Title",
  "redirects": [
    {
      "from": "Original Title",
      "to": "Redirected Title"
    }
  ],
  "outlinks": [
    "Link1",
    "Link2",
    "..."
  ]
}
```

### GET /title
Gets the title and redirects of a Wikipedia page.

**Query Parameters:**
- `page` (required): The Wikipedia page title to query

**Response:**
```json
{
  "title": "Page Title",
  "redirects": [
    {
      "from": "Original Title", 
      "to": "Redirected Title"
    }
  ]
}
```

## Running the Server

### Prerequisites
- Rust (latest stable version)
- Cargo

### Installation and Setup

1. Navigate to the rust-server directory:
```bash
cd rust-server
```

2. Build the project:
```bash
cargo build --release
```

3. Run the server:
```bash
cargo run --release
```

The server will start on `http://localhost:3000`.

### Development Mode

For development with hot reloading:
```bash
cargo run
```

## Example Usage

```bash
# Get links from the "Rust (programming language)" Wikipedia page
curl "http://localhost:3000/?page=Rust_(programming_language)"

# Get just the title and redirects
curl "http://localhost:3000/title?page=Rust_(programming_language)"
```

## Dependencies

- **axum**: Modern web framework for Rust
- **tokio**: Async runtime
- **reqwest**: HTTP client for Wikipedia API calls
- **scraper**: HTML parsing and CSS selector engine
- **serde**: Serialization/deserialization
- **tower-http**: HTTP middleware (CORS support)
- **urlencoding**: URL encoding utilities

## Performance

The Rust implementation provides excellent performance characteristics:
- Zero-cost abstractions
- Efficient memory management
- Fast HTML parsing with `scraper`
- Concurrent request handling with Tokio
- Minimal runtime overhead

## Error Handling

The server handles various error conditions:
- Missing page parameter (400 Bad Request)
- Wikipedia page not found (404 Not Found)
- Network errors (500 Internal Server Error)
- Invalid responses (500 Internal Server Error)
