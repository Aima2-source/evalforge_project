import { EvalForgeStudio } from "@/components/EvalForgeStudio";
import { SessionProvider } from "@/components/SessionContext";

export default function HomePage() {
  return (
    <SessionProvider>
      <EvalForgeStudio />
    </SessionProvider>
  );
}
