import { useEffect, useState } from "react";

type StoredFlag = {
  getValue: () => Promise<boolean>;
  watch: (callback: (value: boolean) => void) => () => void;
};

export function useStoredFlag(item: StoredFlag): boolean {
  const [value, setValue] = useState(false);

  useEffect(() => {
    void item.getValue().then(setValue);

    return item.watch(setValue);
  }, [item]);

  return value;
}
