import { Avatar, AvatarFallback } from "@/components/ui/avatar";

const TEST_USER = {
  name: "Test user",
  email: "test.user@example.com",
  initials: "TU",
};

export function UserCard() {
  return (
    <div className="flex min-h-14 items-center gap-2.5 rounded-lg bg-card p-2.5 shadow-[0_0_0_1px_#18181b0d,0_1px_3px_#18181b0a]">
      <Avatar className="size-7">
        <AvatarFallback className="bg-zinc-200 text-xs font-semibold text-zinc-700">
          {TEST_USER.initials}
        </AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{TEST_USER.name}</span>
        <span className="truncate text-xs text-muted-foreground">{TEST_USER.email}</span>
      </span>
    </div>
  );
}
