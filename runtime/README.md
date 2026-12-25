# Solana compatibility runtime

The WebSocket transport is pinned to rpc-websockets 9.3.10. npm marks this version deprecated. A test with 10.2.3 failed to deliver slot notifications. Verify subscription callbacks and transaction confirmation before changing major versions.

These files are unmodified from the [MIT-licensed Web3.js 1.98.4 package](https://www.npmjs.com/package/@solana/web3.js/v/1.98.4). The SDK maintains its own dependency manifest so that the synchronous transaction API can use Jayson 5.1.0. No third-party installation scripts run. Both builds import Jayson’s browser client. The SDK lists all external runtime packages directly for npm auditing.

| Upstream path | SDK path |
| --- | --- |
| lib/index.cjs.js | index.cjs |
| lib/index.browser.esm.js | browser.js |
| lib/index.d.ts | index.d.ts |
| LICENSE | LICENSE |

To reproduce, run `npm pack @solana/web3.js@1.98.4 --ignore-scripts --json` in an empty directory. Check the archive integrity against the value below, extract the four files and compare their SHA-256 digests with [checksums.json](checksums.json).

```
sha512-vv9lfnvjUsRiq//+j5pBdXig0IQdtzA0BRZ3bXEP4KaIyF1CcaydWqgyzQgfZMNIsWNWmG+AUHwPy4AHOD6gpw==
```

The upstream builds are copied, so npm audit cannot detect advisories in Web3.js itself. Review upstream advisories separately. When updating, compare imports in both builds against the dependency manifest, update the license and checksums, and rerun SDK, browser and isolated installation tests.
