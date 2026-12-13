import { MessagerieDesk } from "@/components/rh/messagerie-desk";
import { currentMessagerieUser, listMessagerieDirectory, listMessagerieThreads } from "@/lib/actions/hr-messagerie";

export const dynamic = "force-dynamic";

export default async function MessageriePage({
  searchParams,
}: {
  searchParams: Promise<{ fil?: string }>;
}) {
  const params = await searchParams;
  const [me, threads, directory] = await Promise.all([
    currentMessagerieUser(),
    listMessagerieThreads(),
    listMessagerieDirectory(),
  ]);
  const setupError = !threads.ok ? threads.error : !directory.ok ? directory.error : !me.ok ? me.error : null;
  return (
    <MessagerieDesk
      meId={me.ok ? me.data.id : ""}
      initialThreads={threads.ok ? threads.data : []}
      directory={directory.ok ? directory.data : []}
      initialThreadId={typeof params.fil === "string" ? params.fil : null}
      setupError={setupError}
    />
  );
}
