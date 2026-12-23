import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";
import { useId, useState } from "react";

function reloadWithoutStoredData() {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.reload();
}

export function WipeDatabaseDrawer({
  onWiped = reloadWithoutStoredData,
}: {
  onWiped?: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [typed, setTyped] = useState("");
  const [wiping, setWiping] = useState(false);
  const [failed, setFailed] = useState(false);
  const word = t("settings.data.word");

  async function wipe() {
    setWiping(true);
    setFailed(false);
    try {
      await api.wipeDatabase();
      onWiped();
    } catch {
      setFailed(true);
      setWiping(false);
    }
  }

  return (
    <Drawer
      showSwipeHandle
      onOpenChange={() => {
        setTyped("");
        setFailed(false);
      }}
    >
      <DrawerTrigger render={<Button variant="destructive" />}>
        {t("settings.data.wipe")}
      </DrawerTrigger>
      <DrawerContent>
        <div className="mx-auto flex w-full max-w-md flex-col">
          <DrawerHeader>
            <DrawerTitle>{t("settings.data.confirmTitle")}</DrawerTitle>
            <DrawerDescription>{t("settings.data.confirmDescription")}</DrawerDescription>
          </DrawerHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (typed === word && !wiping) void wipe();
            }}
          >
            <div className="p-4">
              <Field data-invalid={failed || undefined}>
                <FieldLabel htmlFor={id}>{t("settings.data.typeWord", { word })}</FieldLabel>
                <Input
                  id={id}
                  value={typed}
                  autoComplete="off"
                  onChange={(event) => setTyped(event.target.value)}
                />
                {failed && <FieldError>{t("settings.data.failed")}</FieldError>}
              </Field>
            </div>
            <DrawerFooter>
              <Button type="submit" variant="destructive" disabled={typed !== word || wiping}>
                {wiping && <Spinner data-icon="inline-start" aria-hidden="true" />}
                {t("settings.data.wipe")}
              </Button>
              <DrawerClose render={<Button type="button" variant="outline" />}>
                {t("settings.data.cancel")}
              </DrawerClose>
            </DrawerFooter>
          </form>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
