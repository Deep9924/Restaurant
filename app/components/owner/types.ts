// The owner screen's action dispatcher: posts to /api/owner and resolves
// with the parsed response body.
export type OwnerActFn = (b: Record<string, unknown>) => Promise<Record<string, unknown>>;
