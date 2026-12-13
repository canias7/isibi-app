// A runner that starts and never says it is ready (start-timeout-1213.test.mjs).
process.on("message", () => {});
setInterval(() => {}, 1000);
