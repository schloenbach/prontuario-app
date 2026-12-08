import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Página não encontrada</h1>
      <p className="text-sm text-muted">O endereço não existe ou você não tem acesso a este conteúdo.</p>
      <Link href="/painel" className="font-medium text-primary hover:underline">
        Voltar ao início
      </Link>
    </div>
  );
}
