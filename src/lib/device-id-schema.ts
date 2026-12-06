import { z } from "zod";
import { DEVICE_ID_PATTERN } from "./device-id";

export const DeviceIdSchema = z.string().regex(DEVICE_ID_PATTERN, "Invalid library id.");
