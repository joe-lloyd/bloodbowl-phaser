import { registerHooks } from "node:module";

const NOTHING = `
const nothing = new Proxy(class {}, {
  get: (made, key) => (key === "prototype" ? made.prototype : nothing),
});
export default nothing;
`;

registerHooks({
  resolve: (name, context, next) =>
    name === "phaser"
      ? { url: `data:text/javascript,${encodeURIComponent(NOTHING)}`, shortCircuit: true }
      : next(name, context),
});
