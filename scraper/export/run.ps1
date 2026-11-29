#!/usr/bin/env pwsh

Write-Host "Building Rust SQLite to CSR converter..." -ForegroundColor Green
cargo build --release

if ($LASTEXITCODE -eq 0) {
    Write-Host "Build successful! Running the converter..." -ForegroundColor Green
    Write-Host ""
    cargo run --release
} else {
    Write-Host "Build failed!" -ForegroundColor Red
    exit 1
}
