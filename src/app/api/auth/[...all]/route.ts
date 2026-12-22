import { auth } from "@/backend/infrastructure/authentication/auth";
import { toNextJsHandler } from "better-auth/next-js";
export const { GET, POST } = toNextJsHandler(auth);
