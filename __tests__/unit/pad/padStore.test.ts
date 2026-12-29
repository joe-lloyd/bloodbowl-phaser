import { expect, it } from "vitest";
import { familyOf } from "../../../src/ui/pad/padStore";

it.each([
  { id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", family: "xbox" },
  { id: "Xbox 360 Controller (XInput STANDARD GAMEPAD)", family: "xbox" },
  { id: "045e-0b13-Xbox Wireless Controller", family: "xbox" },
  { id: "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)", family: "dualshock" },
  { id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)", family: "playstation" },
  { id: "DualSense Wireless Controller Extended Gamepad", family: "playstation" },
  { id: "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", family: "nintendo" },
  { id: "Generic USB Joystick", family: "xbox" },
])("shows $family button names for $id", ({ id, family }) => {
  expect(familyOf(id)).toBe(family);
});
