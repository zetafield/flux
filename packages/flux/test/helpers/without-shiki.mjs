// Loaded with `node --import`: makes `import("shiki")` fail as if Shiki
// were not installed.
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(specifier, context, next) {
        if (specifier === "shiki") {
          const error = new Error("Cannot find package 'shiki' imported from " + context.parentURL);
          error.code = "ERR_MODULE_NOT_FOUND";
          throw error;
        }
        return next(specifier, context);
      }
    `),
);
