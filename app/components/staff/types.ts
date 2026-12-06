// The staff screens' action dispatcher: posts to /api/staff (queueing when
// offline) and reports the outcome back to the caller.
export type StaffActFn = (body: Record<string, unknown>, label: string) => Promise<{ ok: boolean; data: Record<string, unknown>; queued?: boolean }>;
