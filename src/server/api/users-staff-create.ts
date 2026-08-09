import { auth } from "@/lib/auth";
import { createStaffRegisteredUser } from "@/lib/staff-user";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { denyUnlessStaff } from "@/lib/staff-access";
import { staffUserCreateSchema } from "@/lib/validations";
import { NextResponse } from "next/server";

/**
 * Cadastro imediato pelo admin/bibliotecário.
 * Sem senha no formulário, sem OTP prévio e sem fila de aprovação.
 * O usuário recebe e-mail para definir a senha (fluxo equivalente a “esqueci a senha”).
 */
export async function POST(request: Request) {
  const session = await auth();
  const denied = denyUnlessStaff(session);
  if (denied) return denied;

  const limited = enforceRateLimit(request, RATE_LIMITS.adminEmailSend);
  if (limited) return limited;

  const body = await request.json();
  const parsed = staffUserCreateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 },
    );
  }

  try {
    const { user, invite } = await createStaffRegisteredUser({
      name: parsed.data.name,
      email: parsed.data.email,
      cpf: parsed.data.cpf || null,
      role: parsed.data.role,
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
      { error: error instanceof Error ? error.message : "Erro ao cadastrar usuário" },
      { status: 400 },
    );
  }
}
