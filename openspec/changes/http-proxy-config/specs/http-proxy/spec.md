# HTTP Proxy

Configure an HTTP/HTTPS proxy for all application outbound requests.

## ADDED Requirements

### Requirement: User can enable/disable proxy from Settings

The Settings page SHALL include a "Network" section with an enable/disable toggle and a proxy URL text input.

#### Scenario: Enable proxy with valid URL
- **WHEN** user toggles proxy ON and enters `http://proxy.example.com:8080`
- **THEN** the value is saved to localStorage
- **THEN** all subsequent application HTTP/HTTPS requests are routed through `http://proxy.example.com:8080`
- **THEN** a "✓ Saved" indicator appears briefly

#### Scenario: Disable proxy
- **WHEN** user toggles proxy OFF
- **THEN** `process.env.HTTP_PROXY` is deleted
- **THEN** all subsequent HTTP/HTTPS requests bypass the proxy

#### Scenario: Empty proxy URL shows warning
- **WHEN** proxy toggle is ON but URL field is empty
- **THEN** a warning indicator is shown (e.g. "Proxy URL required")
- **THEN** proxy is NOT activated

### Requirement: Proxy URL with authentication

The proxy URL SHALL support embedded basic auth credentials in the format `http://user:pass@host:port`.

#### Scenario: Authenticated proxy
- **WHEN** user enters `http://alice:secret@proxy.example.com:8080`
- **THEN** requests use HTTP Basic authentication with the provided credentials

### Requirement: Localhost bypass

`localhost`, `127.0.0.1`, and `[::1]` SHALL always bypass the proxy.

#### Scenario: Localhost requests not proxied
- **WHEN** proxy is enabled and a request targets `http://127.0.0.1:8080/api`
- **THEN** the request is sent directly without going through the proxy

### Requirement: CLI override

The application SHALL accept `--proxy <url>` command-line argument to override the GUI setting.

#### Scenario: CLI proxy on first launch
- **WHEN** the app is launched with `streambert --proxy http://cli-proxy:3128`
- **THEN** proxy is enabled with the CLI-specified URL, regardless of saved settings

#### Scenario: CLI proxy with second instance
- **WHEN** a second instance is launched with `--proxy` while the app is already running
- **THEN** the second instance is rejected (single-instance lock), the first instance is focused, and the CLI proxy value is ignored

### Requirement: Three-layer proxy activation

The proxy SHALL be active across all three network stacks: Electron sessions, Node.js http/https, and subprocesses.

#### Scenario: Renderer fetch uses proxy
- **WHEN** proxy is enabled and `tmdbFetch()` calls `fetch("https://api.themoviedb.org/3/...")` in the renderer
- **THEN** the request is routed through the configured proxy

#### Scenario: Main process HTTPS uses proxy
- **WHEN** proxy is enabled and `allanimeGQL()` calls `https.request()` in the main process
- **THEN** the request is routed through the configured proxy

#### Scenario: Subprocess inherits proxy
- **WHEN** proxy is enabled and `yt-dlp` is spawned
- **THEN** `process.env.HTTP_PROXY` is set to the proxy URL in the subprocess environment

### Requirement: Dynamic reconfiguration

Changing the proxy setting SHALL take effect immediately without restarting the application.

#### Scenario: Toggle proxy while app is running
- **WHEN** proxy is enabled, some requests are made, then proxy is disabled
- **THEN** subsequent requests bypass the proxy without restarting

#### Scenario: Change proxy URL while running
- **WHEN** proxy is enabled with URL A, some requests are made, then URL is changed to B
- **THEN** subsequent requests use proxy B without restarting

### Requirement: Setting persistence

Proxy settings SHALL persist across application restarts via localStorage.

#### Scenario: Restart preserves proxy setting
- **WHEN** user enables proxy with a URL and restarts the app
- **THEN** proxy is still enabled with the same URL on next launch

#### Scenario: Restart with CLI override
- **WHEN** user has proxy enabled with URL A in settings, but launches with `--proxy URL_B`
- **THEN** the CLI value URL_B is used for the session
- **THEN** the saved setting URL A is preserved (not overwritten)
