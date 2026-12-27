# Security Policy

## Reporting a vulnerability

Please report suspected security vulnerabilities responsibly. If private vulnerability reporting is enabled, use the repository's Security tab and submit a private report. Otherwise, contact [the official DNB X account](https://x.com/DNBCommunitySol) and request a private reporting channel. Do not post exploit details publicly or send wallet secrets.

Include the affected URL, a description, non-destructive steps to reproduce, and the potential impact. Do not include private keys, seed phrases, access tokens, or personal data.

## Scope

This repository hosts the public DNB informational website and Creator Hub on GitHub Pages. The website has no project-controlled server or custody of user funds. Creator Hub prepares a local message for submission; external platforms and blockchain protocols have separate security policies.

Do not perform destructive testing, disrupt services, or access data without authorization.

## Site integrity

The project publishes its original Solana mint and official community links on the website. Verify token and pool addresses independently before interacting with third-party services. Never enter a seed phrase or private key on this website.

## Maintaining the CSP

The home page and Creator Hub use script and style SHA-256 hashes in their meta CSP. Recompute the corresponding hashes after any script or style changes, test in a browser before deployment, and avoid allowing unsafe inline JavaScript. Meta CSP does not implement frame-ancestors protection; that requires an HTTP response header.
