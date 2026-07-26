import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  ensureAnonymousUser: vi.fn(),
  getSupabaseBrowserClient: () => ({
    rpc: rpcMock,
  }),
}));

import {
  mapSupabaseError,
  setMySharedSelection,
  setMyUnitAllocation,
} from "./room-api";

describe("contrato das RPCs de alocação", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({ data: null, error: null });
  });

  it("set_my_shared_selection envia p_item_id", async () => {
    await setMySharedSelection("shared-item", true);

    expect(rpcMock).toHaveBeenCalledWith(
      "set_my_shared_selection",
      expect.objectContaining({ p_item_id: "shared-item" }),
    );
  });

  it("set_my_shared_selection envia p_selected", async () => {
    await setMySharedSelection("shared-item", true);

    expect(rpcMock).toHaveBeenCalledWith(
      "set_my_shared_selection",
      expect.objectContaining({ p_selected: true }),
    );
  });

  it("preserva p_selected false no payload", async () => {
    await setMySharedSelection("shared-item", false);

    expect(rpcMock).toHaveBeenCalledWith("set_my_shared_selection", {
      p_item_id: "shared-item",
      p_selected: false,
    });
  });

  it("set_my_unit_allocation envia p_item_id", async () => {
    await setMyUnitAllocation("unit-item", 2);

    expect(rpcMock).toHaveBeenCalledWith(
      "set_my_unit_allocation",
      expect.objectContaining({ p_item_id: "unit-item" }),
    );
  });

  it("set_my_unit_allocation envia p_desired_quantity", async () => {
    await setMyUnitAllocation("unit-item", 2);

    expect(rpcMock).toHaveBeenCalledWith(
      "set_my_unit_allocation",
      expect.objectContaining({ p_desired_quantity: 2 }),
    );
  });

  it("preserva p_desired_quantity zero no payload", async () => {
    await setMyUnitAllocation("unit-item", 0);

    expect(rpcMock).toHaveBeenCalledWith("set_my_unit_allocation", {
      p_item_id: "unit-item",
      p_desired_quantity: 0,
    });
  });
});

describe("diagnóstico de erros do Supabase", () => {
  it("preserva code, message, details e hint", () => {
    const error = mapSupabaseError({
      code: "42702",
      message: 'column reference "item_id" is ambiguous',
      details: "It could refer to a variable or a table column.",
      hint: "Qualify the column reference.",
    });

    expect(error).toMatchObject({
      code: "42702",
      supabaseCode: "42702",
      technicalMessage: 'column reference "item_id" is ambiguous',
      details: "It could refer to a variable or a table column.",
      hint: "Qualify the column reference.",
      message: "Não foi possível concluir a operação. Tente novamente.",
    });
  });

  it("não inclui credenciais extras no diagnóstico registrado", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "42702",
        message: 'column reference "item_id" is ambiguous',
        details: "Ambiguous reference.",
        hint: "Use an alias.",
        authorization: "Bearer should-not-be-logged",
      },
    });

    await expect(setMySharedSelection("shared-item", true)).rejects.toMatchObject(
      { code: "42702" },
    );

    const diagnostic = consoleError.mock.calls[0]?.[1];
    expect(JSON.stringify(diagnostic)).not.toContain("should-not-be-logged");
    expect(diagnostic).toMatchObject({
      operation: "set_my_shared_selection",
      code: "42702",
      context: { itemId: "shared-item", selected: true },
    });
    consoleError.mockRestore();
  });
});
