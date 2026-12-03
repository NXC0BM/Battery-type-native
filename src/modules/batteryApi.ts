import axios from "axios";
import { BATTERY_TYPES_MOCK } from "./mock";
import { Api } from "./generated/BatteryTypeApi";
export interface BatteryAttribute {
  name: string;
  value: string;
  unit?: string | null;
}
export interface BatteryType {
  offlineMock?: boolean;
  id: number;
  modelName: string;
  shortDescription: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  capacityMah: number | null;
  nominalVoltageV: number | null;
  likesCount: number;
  attributes?: BatteryAttribute[];
  isMine?: number;
  isLiked?: number;
  modelUrl?: string | null;
  shortDescriptionEn?: string | null;
  rotationX?: number;
  rotationY?: number;
  feedPosition?: number;
  feedBatch?: number;
}
export const isMock = import.meta.env.VITE_BATTERY_TYPE_MOCK === "true";
export const isNative = import.meta.env.VITE_BATTERY_TYPE_NATIVE === "true";
export const labStage = Number(import.meta.env.VITE_BATTERY_TYPE_STAGE || 8);
export const api = axios.create({
  baseURL: import.meta.env.VITE_BATTERY_TYPE_API_URL || "/api",
  withCredentials: true,
  timeout: 30000,
});
export const generated = new Api({
  baseURL: (import.meta.env.VITE_BATTERY_TYPE_API_URL || "/api").replace(
    /\/api$/,
    "",
  ),
  withCredentials: !isNative,
  timeout: 30000,
});
export async function getBatteryTypePage(
  minCapacityMah = 0,
  page = 1,
  limit = 24,
  allowGuestFallback = false,
): Promise<{
  items: BatteryType[];
  total: number;
  page: number;
  limit: number;
  source?: "api" | "mock";
}> {
  const mockPage = () => {
    const all = BATTERY_TYPES_MOCK.filter(
      (i) => (i.capacityMah ?? 0) >= minCapacityMah,
    );
    return {
      items: all.slice((page - 1) * limit, page * limit).map(mockBatteryType),
      source: "mock" as const,
      total: all.length,
      page,
      limit,
    };
  };
  if (isMock) return mockPage();
  try { return (
    await generated.api.batteryTypeControllerGetList({
      minCapacityMah,
      page,
      limit,
    })
  ).data as unknown as {
    items: BatteryType[];
    total: number;
    page: number;
    limit: number;
    source?: "api" | "mock";
  };
  } catch (error) {
    if (allowGuestFallback && !isNative && unavailable(error)) return mockPage();
    throw error;
  }
}
export const getBatteryTypes = async (min = 0) =>
  (await getBatteryTypePage(min)).items;
export async function getFeedItem(
  id?: number,
  next = false,
  allowGuestFallback = false,
): Promise<BatteryType | null> {
  const mockItem = () => {
    const item = id === undefined ? BATTERY_TYPES_MOCK[0] : BATTERY_TYPES_MOCK.find(i => i.id === id);
    return item ? mockBatteryType(item) : null;
  };
  if (isMock) return mockItem();
  try { return (await api.get("/battery_type/feed", { params: { id, next } })).data; }
  catch (error) {
    // A domain 503 from next=true means the rotation service failed, not an offline API.
    if (allowGuestFallback && !isNative && unavailable(error) &&
        !(next && axios.isAxiosError(error) && error.response?.status === 503)) return mockItem();
    throw error;
  }
}
export const batteryTypeError = (e: unknown) =>
  axios.isAxiosError(e)
    ? JSON.stringify(e.response?.data?.message ?? e.message)
    : String(e);

function unavailable(error: unknown) {
  return axios.isAxiosError(error) && (!error.response || [502, 503, 504].includes(error.response.status));
}
function mockBatteryType(item: BatteryType): BatteryType {
  return { ...item, offlineMock: true, isMine: 0, isLiked: 0 };
}
function proxyMedia(value: string | null | undefined) {
  if (!value || isNative || isMock) return value;
  try {
    const url = new URL(value);
    return url.port === "59000" ? "/battery_type_media" + url.pathname + url.search : value;
  } catch { return value; }
}
function normalizeMedia(data: any): any {
  if (!data || typeof data !== "object") return data;
  if (Array.isArray(data)) return data.map(normalizeMedia);
  if (Array.isArray(data.items)) return { ...data, items: data.items.map(normalizeMedia) };
  if (typeof data.modelName === "string") return { ...data,
    imageUrl: proxyMedia(data.imageUrl), videoUrl: proxyMedia(data.videoUrl), modelUrl: proxyMedia(data.modelUrl) };
  return data;
}
for (const client of [api, generated.instance]) {
  client.interceptors.response.use(response => { response.data = normalizeMedia(response.data); return response; });
}
export async function configureNativeApi() {
  if (!isNative) return;
  const { invoke } = await import("@tauri-apps/api/core");
  const endpoint = await invoke<string>("battery_type_api_url");
  api.defaults.baseURL = endpoint;
  generated.instance.defaults.baseURL = endpoint.replace(/\/api$/, "");
}
