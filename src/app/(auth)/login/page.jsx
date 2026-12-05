import { AuthForm } from "@/components/layout/AuthForm";
export default async function Login({ searchParams }) {
  const query = await searchParams;
  return <AuthForm confirmationFailed={query.confirmacao === "erro"} />;
}
