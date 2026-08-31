import { PrismaAdapter } from "@next-auth/prisma-adapter";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "./prisma";

/**
 * Dev-only sign-in so the app can be demoed (and the studio UI reached)
 * without Google OAuth credentials. Off unless DEV_LOGIN=true.
 */
export const devLoginEnabled =
  process.env.NODE_ENV !== "production" && process.env.DEV_LOGIN === "true";

const providers = [
  GoogleProvider({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  }),
];

if (devLoginEnabled) {
  providers.push(
    CredentialsProvider({
      id: "dev-login",
      name: "Demo login",
      credentials: { email: { label: "Email", type: "email" } },
      async authorize(credentials) {
        const email = (credentials?.email || "demo@punchcut.ai").toLowerCase().trim();
        const user = await prisma.user.upsert({
          where: { email },
          update: {},
          create: {
            email,
            name: email.split("@")[0] || "Demo Creator",
            credits: Number(process.env.DEV_START_CREDITS || 5000),
          },
        });
        return { id: user.id, email: user.email, name: user.name };
      },
    })
  );
}

export const authOptions = {
  adapter: PrismaAdapter(prisma),
  providers,
  // Credentials sign-in requires JWT sessions; OAuth works with both.
  session: { strategy: devLoginEnabled ? "jwt" : "database" },
  callbacks: {
    async session({ session, user, token }) {
      if (session.user) {
        if (user) {
          session.user.id = user.id;
          session.user.credits = user.credits;
        } else if (token?.sub) {
          session.user.id = token.sub;
          const dbUser = await prisma.user.findUnique({
            where: { id: token.sub },
            select: { credits: true },
          });
          session.user.credits = dbUser?.credits ?? 0;
        }
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: "/login",
  },
};

export default authOptions;
