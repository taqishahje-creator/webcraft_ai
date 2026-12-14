import assert from "node:assert/strict";
import test from "node:test";
import { ComponentType, TemplateStatus, Visibility } from "../src/domain/enums";
import { ValidationError } from "../src/domain/errors";
import { ComponentSpec } from "../src/domain/models";
import { SchemaValidator } from "../src/validation/SchemaValidator";

const validSpec = (): ComponentSpec => ({
  type: ComponentType.FORM,
  properties: { fields: [] },
  theme: {
    primaryColor: "#2563eb",
    backgroundColor: "#ffffff",
    borderRadius: "8px",
    fontFamily: "Inter, sans-serif",
  },
});

test("SchemaValidator white-box boundary and malformed-input cases", async (t) => {
  const validator = new SchemaValidator();

  await t.test("accepts prompt at minimum and maximum permitted lengths", () => {
    assert.doesNotThrow(() => validator.validateRequest("12345"));
    assert.doesNotThrow(() => validator.validateRequest("x".repeat(2000)));
  });

  await t.test("rejects prompt below minimum, above maximum, and non-string values", () => {
    for (const prompt of ["1234", "x".repeat(2001), "", null, 123]) {
      assert.throws(() => validator.validateRequest(prompt), ValidationError);
    }
  });

  await t.test("accepts complete specification with supported CSS token formats", () => {
    assert.doesNotThrow(() => validator.validateSpecification(validSpec()));
    const spec = validSpec();
    spec.theme.borderRadius = "1.25rem";
    assert.doesNotThrow(() => validator.validateSpecification(spec));
  });

  await t.test("rejects unknown component type and missing properties", () => {
    const invalidType = { ...validSpec(), type: "BUTTON" as ComponentType };
    assert.throws(() => validator.validateSpecification(invalidType), /Invalid component type/);
    const missingProperties = { ...validSpec(), properties: null as unknown as Record<string, unknown> };
    assert.throws(() => validator.validateSpecification(missingProperties), /Spec properties missing/);
  });

  await t.test("rejects missing theme fields and unsafe theme CSS", () => {
    const missing = validSpec();
    missing.theme.fontFamily = "";
    assert.throws(() => validator.validateSpecification(missing), /Theme config is incomplete/);

    const unsafeColor = validSpec();
    unsafeColor.theme.primaryColor = "#fff;display:none";
    assert.throws(() => validator.validateSpecification(unsafeColor), /invalid CSS/);

    const unsafeRadius = validSpec();
    unsafeRadius.theme.borderRadius = "8px;position:fixed";
    assert.throws(() => validator.validateSpecification(unsafeRadius), /border radius is invalid/);

    const unsafeFont = validSpec();
    unsafeFont.theme.fontFamily = "Arial; color:red";
    assert.throws(() => validator.validateSpecification(unsafeFont), /font family is invalid/);
  });

  await t.test("template title bounds and enum values are enforced", () => {
    const validTemplate = {
      title: "x".repeat(120),
      specification: validSpec(),
      visibility: Visibility.PRIVATE,
      status: TemplateStatus.DRAFT,
    };
    assert.doesNotThrow(() => validator.validateTemplate(validTemplate));
    assert.throws(() => validator.validateTemplate({ ...validTemplate, title: "x".repeat(121) }), /120 characters/);
    assert.throws(() => validator.validateTemplate({ ...validTemplate, title: " " }), /title is required/);
    assert.throws(() => validator.validateTemplate({ ...validTemplate, visibility: "HIDDEN" as Visibility }), /Invalid visibility/);
    assert.throws(() => validator.validateTemplate({ ...validTemplate, status: "ARCHIVED" as TemplateStatus }), /Invalid status/);
  });
});
