import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import type { Role } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { recordAdminConsent } from "@/lib/lgpd";
import { issuePasswordSetupCode } from "@/lib/password-reset";
import { roleLabel } from "@/lib/roles";

export async function createStaffRegisteredUser(input: {
  name: string;
  email: string;
  cpf?: string | null;
  role: Role;
  adminId: string;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const cpf = input.cpf?.trim() ? input.cpf.trim() : null;

  const existingEmail = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existingEmail) {
    throw new Error("Este e-mail já está cadastrado");
  }

  if (cpf) {
    const existingCpf = await prisma.user.findUnique({
      where: { cpf },
      select: { id: true },
    });
    if (existingCpf) {
      throw new Error("Este CPF já está cadastrado");
    }
  }

  // Senha aleatória inutilizável: o usuário define a própria via e-mail de convite.
  const temporaryPassword = randomBytes(32).toString("hex");
  const passwordHash = await hash(temporaryPassword, 10);

  const user = await prisma.user.create({
    data: {
      name,
      email: normalizedEmail,
      cpf,
      password: passwordHash,
      role: input.role,
    },
    select: {
      id: true,
      name: true,
      email: true,
      cpf: true,
      role: true,
      createdAt: true,
    },
  });

  await recordAdminConsent(user.id, input.adminId);

  const invite = await issuePasswordSetupCode({
    userId: user.id,
    name: user.name,
    email: user.email,
    kind: "invite",
    background: true,
  });

  return {
    user,
    invite: {
      ...invite,
      message: `Usuário cadastrado como ${roleLabel(user.role)}. Enviamos um e-mail para definição da senha de acesso.`,
    },
  };
}

/** Atalho do balcão: sempre cria leitor. */
export async function createQuickReader(input: {
  name: string;
  email: string;
  cpf?: string | null;
  adminId: string;
}) {
  const result = await createStaffRegisteredUser({
    ...input,
    role: "READER",
  });

  return {
    ...result,
    invite: {
      ...result.invite,
      message:
        "Leitor cadastrado. Enviamos um e-mail para que ele possa definir a senha de acesso.",
    },
  };
}
