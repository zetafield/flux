/** An error caused by the user's site, with the file it came from. */
export class FluxError extends Error {
  constructor(message, { file, cause } = {}) {
    super(file ? `${message}\n  in ${file}` : message, { cause });
    this.name = "FluxError";
    this.file = file;
  }
}

/** Re-throw any error with the file it happened in, unless it already says. */
export function inFile(error, file) {
  if (error instanceof FluxError) {
    return error.file ? error : new FluxError(error.message, { file, cause: error.cause });
  }
  return new FluxError(error.message, { file, cause: error });
}
