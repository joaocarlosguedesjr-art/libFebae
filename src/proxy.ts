import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { isAdmin, isStaff } from "@/lib/roles";

const staffPaths = [
  "/usuarios",
  "/acervo/novo",
  "/acervo/nova-versao",
  "/acervo/organizacao",
  "/emprestimos/novo",
  "/emprestimos/solicitacoes",
  "/lgpd/solicitacoes",
  "/configuracoes",
];

const adminOnlyPaths = ["/aprovacoes"];

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  if (req.nextUrl.pathname === "/") {
    const target = req.auth ? "/dashboard" : "/catalogo";
    return NextResponse.redirect(new URL(target, req.nextUrl.origin));
  }

  if (!req.auth) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", req.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  const role = req.auth.user?.role;

  const isAdminOnlyRoute = adminOnlyPaths.some((path) =>
    req.nextUrl.pathname.startsWith(path),
  );

  if (isAdminOnlyRoute && !isAdmin(role)) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  }

  const isStaffRoute = staffPaths.some((path) =>
    req.nextUrl.pathname.startsWith(path),
  );

  if (isStaffRoute && !isStaff(role)) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/",
    "/dashboard/:path*",
    "/acervo/:path*",
    "/emprestimos/:path*",
    "/usuarios/:path*",
    "/meus-dados/:path*",
    "/lgpd/:path*",
    "/configuracoes/:path*",
    "/aprovacoes/:path*",
    "/privacidade/aceite",
  ],
};
