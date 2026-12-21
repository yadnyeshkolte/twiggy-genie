import { publicUser } from "@/lib/auth";
import { readJson, withUser } from "@/lib/api";
import { profileSchema, updateProfile } from "@/services/users";

export const GET = withUser(async (user) => ({ user: publicUser(user) }));

export const PUT = withUser(async (user, req) => {
  const updated = await updateProfile(user, profileSchema.parse(await readJson(req)));
  return { user: publicUser(updated) };
});
