import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

function gabungkanRoles(roleUtama: string, rolesTambahan: string[] = []) {
  return Array.from(
    new Set([roleUtama, ...rolesTambahan.filter((role) => role !== roleUtama)]),
  );
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt" },
  providers: [
    Credentials({
      credentials: {
        nip: {},
        nis: {}, // ← baru (untuk ortu)
        password: {},
      },
      async authorize(credentials) {
        const password =
          typeof credentials?.password === "string" ? credentials.password : "";

        const nip =
          typeof credentials?.nip === "string" ? credentials.nip.trim() : "";

        const nis =
          typeof credentials?.nis === "string" ? credentials.nis.trim() : "";

        if (!password) {
          return null;
        }

        // ── Login ORTU menggunakan NIS ──────────────────────────
        if (nis) {
          const ortu = await prisma.userOrtu.findUnique({
            where: {
              nis,
            },
            include: {
              siswa: true,
            },
          });

          if (!ortu?.aktif) {
            return null;
          }

          const passwordValid = await bcrypt.compare(password, ortu.password);

          if (!passwordValid) {
            return null;
          }

          return {
            id: ortu.id,
            name: ortu.nama,
            nip: ortu.nis,
            nis: ortu.nis,
            role: "ORTU",
            roles: ["ORTU"],
            siswaId: ortu.siswaId,
          };
        }

        // ── Login User menggunakan NIP ──────────────────────────
        // ADMIN, PIMPINAN, GURU, STAFF, dan PIKET
        if (nip) {
          const user = await prisma.user.findUnique({
            where: {
              nip,
            },
          });

          if (!user?.aktif) {
            return null;
          }

          const passwordValid = await bcrypt.compare(password, user.password);

          if (!passwordValid) {
            return null;
          }

          return {
            id: user.id,
            name: user.nama,
            nip: user.nip,
            role: user.role,
            roles: gabungkanRoles(user.role, user.rolesTambahan),
            siswaId: null,
          };
        }

        return null;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const authUser = user as typeof user & {
          nip: string;
          role: string;
          roles: string[];
          siswaId: string | null;
        };

        token.id = authUser.id;
        token.nip = authUser.nip;
        token.role = authUser.role;
        token.roles = authUser.roles;
        token.siswaId = authUser.siswaId ?? null;
      }

      // Employee roles are mutable. Refresh from the database before exposing
      // permissions so an old JWT cannot retain a removed employee role.
      if (!user && (token.role === "GURU" || token.role === "STAFF")) {
        if (typeof token.id !== "string") return null;
        const current = await prisma.user.findUnique({
          where: { id: token.id },
          select: { aktif: true, role: true, rolesTambahan: true },
        });
        if (!current?.aktif) return null;
        // Never upgrade a previously issued employee token to a privileged role.
        if (current.role !== "GURU" && current.role !== "STAFF") return null;
        token.role = current.role;
        token.roles = gabungkanRoles(current.role, current.rolesTambahan);
      }

      /*
       * Fallback untuk token lama yang belum memiliki
       * field roles.
       */
      if (!Array.isArray(token.roles) && token.role) {
        token.roles = [String(token.role)];
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;

        session.user.nip = token.nip as string;

        session.user.role = token.role as string;

        session.user.roles = Array.isArray(token.roles)
          ? token.roles.map(String)
          : token.role
            ? [String(token.role)]
            : [];

        session.user.siswaId = (token.siswaId as string | null) ?? null;
      }

      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
});
