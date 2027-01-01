import { beforeAll, describe, expect, it } from "vitest";
import {
  changedFields,
  isPhoneField,
  isReadOnlyField,
  phoneText,
  rememberFields,
  typedState,
} from "../src/lib/dom/fields";

function field(html: string): HTMLElement {
  document.body.innerHTML = html;

  const found = document.querySelector<HTMLElement>("input, textarea, select, [role]");

  if (!found) {
    throw new Error("No field in the fixture");
  }

  return found;
}

function setValue(selector: string, value: string) {
  const element = document.querySelector<HTMLInputElement>(selector);

  if (!element) {
    throw new Error(`No ${selector} in the fixture`);
  }

  element.value = value;
}

beforeAll(() => {
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getBoundingClientRect = () => DOMRect.fromRect({ width: 100, height: 20 });
});

describe("typedState", () => {
  it("matches when the field shows the text, with formatting or a fixed prefix", () => {
    expect(typedState(field('<input value="Victor">'), "Victor")).toBe("matches");
    expect(typedState(field('<input value="14 Mar 1994">'), "14/Mar/1994")).toBe("matches");
    expect(typedState(field('<input value="+234 803 123 4567">'), "8031234567")).toBe("matches");
    expect(typedState(field('<div role="textbox">red dress</div>'), "Red Dress")).toBe("matches");
  });

  it("tells an empty field from one that shows something else", () => {
    expect(typedState(field('<input value="LagosLagos">'), "Lagos")).toBe("differs");
    expect(typedState(field('<input value="">'), "Victor")).toBe("empty");
    expect(typedState(field('<input value="+234 07">'), "08031234567")).toBe("differs");
    expect(typedState(field('<input value="02 Jan 2015">'), "14/Mar/1994")).toBe("differs");
  });

  it("notices when the keys went into a search box that opened on top", () => {
    const original = field('<input value=""><input id="popup" value="London">');

    document.querySelector<HTMLInputElement>("#popup")?.focus();
    expect(typedState(original, "London")).toBe("moved");
  });
});

describe("isReadOnlyField", () => {
  it("flags read-only and disabled fields only", () => {
    expect(isReadOnlyField(field('<input readonly placeholder="DD/MMM/YYYY">'))).toBe(true);
    expect(isReadOnlyField(field("<textarea disabled></textarea>"))).toBe(true);
    expect(isReadOnlyField(field('<input placeholder="Enter">'))).toBe(false);
    expect(isReadOnlyField(field('<div role="combobox">Nigeria</div>'))).toBe(false);
  });
});

describe("phone fields", () => {
  it("recognises phone boxes by type, autocomplete or words", () => {
    expect(isPhoneField(field('<input type="tel">'))).toBe(true);
    expect(isPhoneField(field('<input autocomplete="tel-national">'))).toBe(true);
    expect(isPhoneField(field('<input name="mobileNumber">'))).toBe(true);
    expect(isPhoneField(field('<input name="hotel">'))).toBe(false);
  });

  it("types only the national number when the box keeps its country code", () => {
    expect(phoneText("+234 ", "08031234567")).toBe("8031234567");
    expect(phoneText("+234", "+2348031234567")).toBe("8031234567");
    expect(phoneText("", "08031234567")).toBe("08031234567");
    expect(phoneText("", "+1 (415) 555-0100")).toBe("14155550100");
  });
});

describe("changedFields", () => {
  it("names the fields that changed since they were remembered, never their values", () => {
    document.body.innerHTML = `
      <input aria-label="First Name" value="Victor">
      <input aria-label="Middle Name" value="">
      <input aria-label="Date of Birth" value="14 Mar 1994">
      <input aria-label="Email" value="me@example.com">
    `;

    rememberFields();
    setValue("[aria-label='Middle Name']", "Chidi");
    setValue("[aria-label='Date of Birth']", "02 Jan 2015");
    setValue("[aria-label='Email']", "");

    const changes = changedFields();

    expect(changes).toEqual([
      'textbox "Middle Name" (filled)',
      'textbox "Date of Birth" (changed)',
      'textbox "Email" (cleared)',
    ]);
    expect(changes.join(" ")).not.toMatch(/Chidi|2015|example\.com/);
  });

  it("reports nothing when the page was replaced", () => {
    document.body.innerHTML = '<input aria-label="Name" value="">';
    rememberFields();
    document.body.innerHTML = '<input aria-label="Name" value="filled">';

    expect(changedFields()).toEqual([]);
  });
});
