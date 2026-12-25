import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EllipsisVertical } from "lucide-react";
import { Fragment } from "react";

export interface RowAction {
  label: string;
  onSelect?: () => void;
  href?: string;
  destructive?: boolean;
}

interface RowActionsProps {
  label: string;
  groups: RowAction[][];
  disabled?: boolean;
}

export function RowActions({ label, groups, disabled }: RowActionsProps) {
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={label} disabled={disabled} />}
        >
          <EllipsisVertical aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {groups.map((actions, index) => (
            <Fragment key={actions[0]?.label}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                {actions.map(({ label, onSelect, href, destructive }) => (
                  <DropdownMenuItem
                    key={label}
                    variant={destructive ? "destructive" : "default"}
                    onClick={onSelect}
                    render={href ? (props) => <a {...props} href={href} /> : undefined}
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
