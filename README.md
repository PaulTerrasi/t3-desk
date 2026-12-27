# Unofficial fork of T3 Code

This is an independent desktop frontend for [T3 Code](https://github.com/pingdotgg/t3code). It is not affiliated with, endorsed by or maintained by T3 Tools, Inc.

When several agents are working at once, the sidebar helps you find the ones waiting on you. For example, if one agent is waiting for permission while five run tests, you can open the request without checking all six conversations.

## What's different

- **Workstreams.** Choose or create a group before sending the first message. You can also start a conversation without a group.
- **Agent groups.** Keep the lead, a Review conversation and the workers together. Expand the group to inspect individual threads. [Set up a group](desk/swarms.md).
- **Review queue.** Browse pending decisions, see the surrounding conversation and send a reply back to the lead. A thread can show why it stopped, including a permission request, a limit or a dropped connection.
- **Plan limits.** See remaining allowances and reset times where providers report them. Missing readings stay unknown.

## Try it on macOS

The frontend runs in the official Nightly desktop app. The server and mobile apps stay unchanged. Each [release](https://github.com/PaulTerrasi/t3-desk/releases) targets one exact Nightly version.

A custom frontend has desktop permissions. Review the source and [verify the signed release](desk/README.md) before selecting its `web` folder under **View > Use Custom Frontend**. If your Nightly has no matching release, keep the bundled frontend. You can return to it with **View > Restore Bundled Frontend**.

See the [upstream documentation](docs/README.md) for the features shared with T3 Code. The [MIT license](LICENSE) covers the source code. [Trademarks and branding](TRADEMARK.md) are separate.
