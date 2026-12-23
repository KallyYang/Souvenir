import type { NextRequest } from "next/server";
import {
  isPasswordAuthEnabled,
  SESSION_COOKIE,
  verifyCloudflareAccessToken,
  verifySessionToken,
} from "@/lib/auth";
import { readImage } from "@/lib/r2";

const imageTypes = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["gif", "image/gif"],
  ["heic", "image/heic"],
  ["avif", "image/avif"],
]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  });

  const passwordEnabled = await isPasswordAuthEnabled();
  const token = passwordEnabled
    ? request.cookies.get(SESSION_COOKIE)?.value
    : request.headers.get("Cf-Access-Jwt-Assertion");
  const verify = passwordEnabled ? verifySessionToken : verifyCloudflareAccessToken;
  if (!token || !(await verify(token))) {
    return new Response(null, { status: 401, headers });
  }

  const { key } = await params;
  const objectKey = key.join("/");
  const match = /^\d{4}\/(?:0[1-9]|1[0-2])\/[\w-]+\.([a-z]+)$/i.exec(objectKey);
  const contentType = match && imageTypes.get(match[1].toLowerCase());
  if (key.length !== 3 || key.some((segment) => segment.includes("/")) || !contentType) {
    return new Response(null, { status: 404, headers });
  }

  const body = await readImage(objectKey);
  if (!body) return new Response(null, { status: 404, headers });

  headers.set("Content-Type", contentType);
  return new Response(body, { headers });
}
