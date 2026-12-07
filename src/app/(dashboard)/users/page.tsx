import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { UserManagementClient } from "@/components/users/user-management-client";

export default async function UsersPage() {
  const admin = await requireAdmin();
  if (!admin) {
    redirect("/");
  }

  return <UserManagementClient />;
}
