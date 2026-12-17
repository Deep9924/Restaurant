export type ProviderResource = "catalog" | "orders" | "payments" | "refunds";
export type ProviderRequest = { resource: ProviderResource; externalId?: string; payload?: unknown };
export type ProviderResult = { provider: string; resource: ProviderResource; status: number; data: unknown };
export interface PosProviderAdapter {
  readonly provider: "square" | "clover" | "toast";
  health(): Promise<ProviderResult>;
  request(input: ProviderRequest): Promise<ProviderResult>;
}
