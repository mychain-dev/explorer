# @mychain/nano-explorer

The hosted Explorer inspects a connected chain. **Actions → Deploy to Nano**
imports a smaller, read-only checkpoint display. A host can pass the result
of `await connection.head()` to `display`. Query `current`, subscribe to
`changed`, or call `clear` when the source disconnects. The component has
no wallet access and receives only block number, block hash and state root.
