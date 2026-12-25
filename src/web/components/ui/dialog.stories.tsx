import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

function NestedConfirmation() {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" />}>Delete</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this item?</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Body() {
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>New item</DialogTitle>
        <DialogDescription>Grows out of the control that opened it.</DialogDescription>
      </DialogHeader>
      <NestedConfirmation />
    </DialogContent>
  );
}

function Triggers() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-start gap-3">
      <Dialog>
        <DialogTrigger render={<Button />}>
          <PlusIcon /> New item
        </DialogTrigger>
        <Body />
      </Dialog>
      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Edit</DialogTrigger>
        <Body />
      </Dialog>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" />}>Menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => setOpen(true)}>Edit from menu</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="secondary" onClick={() => setTimeout(() => setOpen(true), 1500)}>
        Open later, without origin
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <Body />
      </Dialog>
    </div>
  );
}

const meta = {
  title: "UI/Dialog",
  component: Triggers,
} satisfies Meta<typeof Triggers>;

export default meta;

export const Morph: StoryObj<typeof meta> = {};
