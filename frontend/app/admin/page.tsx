"use client";

import { useEffect, Suspense } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const AdminDashboard = dynamic(
  () => import("@/components/AdminDashboard").then((mod) => mod.AdminDashboard),
  { ssr: false }
);

export default function AdminPage() {
  const router = useRouter();
  const { account, isAuthenticated, isLoading, logout } = useAuth();

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (account?.role !== "admin") {
      router.replace("/inicio");
      return;
    }
  }, [isAuthenticated, isLoading, account, router]);

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  if (isLoading || account?.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="w-12 h-12 animate-spin text-primary" />
        </div>
      }
    >
      <AdminDashboard account={account} onLogout={handleLogout} />
    </Suspense>
  );
}
