import type { KeyName, PageAction } from "../types";

const keyNames: Record<string, KeyName> = {
  enter: "Enter",
  escape: "Escape",
  esc: "Escape",
  tab: "Tab",
};

export function parseCommands(input: string): PageAction[] | null {
  const parts = input
    .split(/[;\n]/)
    .map((part) => part.trim())
    .filter((part) => part !== "");

  if (parts.length === 0) {
    return null;
  }

  const actions: PageAction[] = [];

  for (const part of parts) {
    const action = parseCommand(part);

    if (!action) {
      return null;
    }

    actions.push(action);
  }

  return actions;
}

function parseCommand(command: string): PageAction | null {
  const click = /^click\s+(\d+)$/i.exec(command);

  if (click) {
    return { kind: "click", index: Number(click[1]) };
  }

  const type = /^type\s+(\d+)\s+(.+)$/i.exec(command);

  if (type?.[2]) {
    return { kind: "type", index: Number(type[1]), text: type[2] };
  }

  const select = /^select\s+(\d+)\s+(.+)$/i.exec(command);

  if (select?.[2]) {
    return { kind: "select", index: Number(select[1]), option: select[2].trim() };
  }

  const upload = /^upload\s+(\d+)\s+(.+)$/i.exec(command);

  if (upload?.[2]) {
    return { kind: "upload", index: Number(upload[1]), files: [upload[2].trim()] };
  }

  const press = /^press\s+(\w+)$/i.exec(command);
  const key = press?.[1] ? keyNames[press[1].toLowerCase()] : undefined;

  if (key) {
    return { kind: "press", key };
  }

  const scroll = /^scroll\s+(up|down)$/i.exec(command);

  if (scroll?.[1]) {
    return { kind: "scroll", direction: scroll[1].toLowerCase() === "up" ? "up" : "down" };
  }

  const goto = /^goto\s+(\S+)$/i.exec(command);
  const url = goto?.[1] ? normalizeUrl(goto[1]) : null;

  if (url) {
    return { kind: "goto", url };
  }

  return null;
}

function normalizeUrl(raw: string): string | null {
  const withScheme = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;

  try {
    const url = new URL(withScheme);

    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
