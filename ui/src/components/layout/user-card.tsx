import { Avatar, AvatarFallback } from "@/components/ui/avatar";

const TEST_USER = {
  name: "Test user",
  email: "test.user@example.com",
  initials: "TU",
};

export function UserCard() {
  return (
    <div className="flex items-center gap-2.5 border-t p-2 pt-3">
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
