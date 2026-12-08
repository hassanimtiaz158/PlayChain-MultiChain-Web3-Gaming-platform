import { NotImplementedError } from "../lib/errors.js";

export const notImplemented =
  (resource: string) => async (): Promise<never> => {
    throw new NotImplementedError(resource);
  };
