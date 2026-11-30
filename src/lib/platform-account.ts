import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as platform from "./platform-account.server";

const credentials = z.object({
  email: z.string().trim().max(254),
  password: z.string().max(1024),
});

export const getPlatformAccount = createServerFn({ method: "GET" }).handler(() =>
  platform.getAccount(),
);

export const registerPlatform = createServerFn({ method: "POST" })
  .validator(credentials)
  .handler(({ data }) => platform.authenticate("register", data));

export const signInPlatform = createServerFn({ method: "POST" })
  .validator(credentials)
  .handler(({ data }) => platform.authenticate("login", data));

export const signOutPlatform = createServerFn({ method: "POST" }).handler(() => platform.signOut());

export const getPlatformKeys = createServerFn({ method: "GET" }).handler(() => platform.list());

export const generatePlatformKey = createServerFn({ method: "POST" }).handler(() => platform.generate());

export const recoverPlatformKey = createServerFn({ method: "POST" })
  .validator(z.object({ keyId: z.string().uuid(), shares: z.array(z.enum(["A", "B", "C"])).max(3) }))
  .handler(({ data }) => platform.recover(data));
