import { auth } from "@/lib/auth";
import { createQuickReader } from "@/lib/quick-reader";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { denyUnlessStaff } from "@/lib/staff-access";
import { quickReaderSchema } from "@/lib/validations";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const session = await auth();
  const denied = denyUnlessStaff(session);
  if (denied) return denied;

  const limited = enforceRateLimit(request, RATE_LIMITS.adminEmailSend);
  if (limited) return limited;

  const body = await request.json();
  const parsed = quickReaderSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 },
    );
  }

  try {
    const { user, invite } = await createQuickReader({
      name: parsed.data.name,
      email: parsed.data.email,
      cpf: parsed.data.cpf || null,
      adminId: session!.user.id,
    });

    return NextResponse.json(
      {
        ...user,
        inviteSent: true,
        emailMasked: invite.emailMasked,
        message: invite.message,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erro ao cadastrar leitor" },
      { status: 400 },
    );
  }
}
