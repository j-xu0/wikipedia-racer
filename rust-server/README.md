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
- C compiler and linker (required for some dependencies)

#### Ubuntu/Debian:
```bash
sudo apt install build-essential pkg-config libssl-dev
```

#### Other Linux distributions:
- **CentOS/RHEL/Fedora**: `sudo yum groupinstall "Development Tools" && sudo yum install pkg-config openssl-devel` or `sudo dnf groupinstall "Development Tools" && sudo dnf install pkg-config openssl-devel`
- **Arch Linux**: `sudo pacman -S base-devel pkg-config openssl`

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
- **tokio**: Async runtime with excellent performance
- **reqwest**: HTTP client with HTTP/2 support and connection pooling
- **scraper**: Fast HTML parsing and CSS selector engine  
- **serde**: High-performance serialization/deserialization
- **simd-json**: SIMD-accelerated JSON parsing for maximum speed
- **ahash**: Faster hash function for better HashSet performance
- **smallvec**: Stack-allocated vectors for small collections
- **tower-http**: HTTP middleware (CORS support)
- **urlencoding**: Efficient URL encoding utilities

## Performance

The Rust implementation provides excellent performance characteristics that should exceed Node.js performance:

### Key Optimizations:
- **HTTP/2 with optimized connection pooling** - Reuses connections efficiently
- **Semaphore-controlled concurrency** - Limits concurrent requests to prevent file descriptor exhaustion
- **TCP optimizations** - No-delay and keep-alive for faster networking
- **Faster hashing** - AHash instead of default hasher for ~2x speed
- **Pre-allocated collections** - Reduces memory allocations
- **Efficient string operations** - Minimized allocations and copies
- **Zero-cost abstractions** - Rust's compile-time optimizations
- **Concurrent request handling** - Tokio's async runtime with controlled parallelism

### Concurrency Management:
- **100 concurrent HTTP requests** - Balanced between performance and resource usage
- **10 idle connections per host** - Efficient connection reuse
- **Graceful degradation** - Returns 503 Service Unavailable when overloaded
- **Detailed error logging** - Helps diagnose performance issues

### Expected Performance Benefits:
- **Lower latency** - Compiled code vs interpreted JavaScript
- **Higher throughput** - Better memory management and CPU utilization  
- **Reduced memory usage** - No garbage collection overhead
- **Better scaling** - More efficient async/await implementation

## Error Handling

The server handles various error conditions:
- Missing page parameter (400 Bad Request)
- Wikipedia page not found (404 Not Found)
- Network errors (500 Internal Server Error)
- Invalid responses (500 Internal Server Error)
