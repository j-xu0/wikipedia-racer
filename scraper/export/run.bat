@echo off
echo Building Rust SQLite to CSR converter...
cargo build --release

if %ERRORLEVEL% EQU 0 (
    echo Build successful! Running the converter...
    echo.
    cargo run --release
) else (
    echo Build failed!
    exit /b 1
)
