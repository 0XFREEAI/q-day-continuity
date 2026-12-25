# Solana compatibility runtime

For signature-only confirmation, both builds call [the history adapter](history.cjs) after signature validation. It accepts only a finalized status and preserves the transaction error field. Pending or missing records, unsupported history queries and lookups taking longer than four seconds fall back to the live path. Blockheight and durable nonce strategies keep their original expiry checks.

The SDK uses rpc-websockets 10.2.3. The transport expects an explicit notification field for messages without an ID. [The adapter](notifications.cjs) maps the seven Solana subscription methods supported by this runtime to that field. Requests and ordinary replies keep their original wire format.

The files below come from the [MIT-licensed Web3.js 1.98.4 package](https://www.npmjs.com/package/@solana/web3.js/v/1.98.4). The Node and browser builds pass the adapter as the fifth CommonClient constructor argument. The browser build also imports it. The SDK lists runtime dependencies directly for npm auditing, including Jayson 5.1.0.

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

The runtime test reverses only the documented adapter changes before checking the upstream digests. The [security monitor](../.github/workflows/web3-security.yml) checks the version and integrity in [upstream.json](upstream.json) against npm and queries npm and OSV for advisories. When updating, review imports and dependencies, update the license, metadata and digests, and rerun SDK, browser and isolated installation tests.
