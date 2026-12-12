import { describe, it, expect, vi, beforeEach } from "vitest";
import { Result } from "@marivo/utils";
import {
  AnnotationLineNotFound,
  AnnotationNotFound,
  AnnotationRangeInvalid,
  CreateAnnotationUseCase,
  DeleteAnnotationUseCase,
  ListAnnotationsUseCase,
} from "./annotations.use-cases.ts";
import type { AnnotationsRepository } from "./annotations.repository.ts";
import {
  PlayAccessForbidden,
  PlayNotFound,
  type UserPlaysRepository,
} from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import type { ScriptAnnotation } from "./annotations.models.ts";

const URI = "550e8400-e29b-41d4-a716-446655440000";
const LINE_ID = "123e4567-e89b-42d3-a456-426614174000";

const sampleAnnotation: ScriptAnnotation = {
  id: "223e4567-e89b-42d3-a456-426614174000",
  lineId: LINE_ID,
  startChar: null,
  endChar: null,
  text: "Check the delivery here",
  authorId: 7,
  authorName: "alice",
  createdDate: new Date("2026-12-10T10:00:00Z"),
};

describe("annotations use cases (unit, mocked repositories) (#310)", () => {
  let annotationsRepository: vi.Mocked<AnnotationsRepository>;
  let userPlaysRepository: vi.Mocked<UserPlaysRepository>;
  let userContext: UserContextService;

  beforeEach(() => {
    annotationsRepository = {
      listByScript: vi.fn(),
      lineExists: vi.fn(),
      getSavedLineText: vi.fn(),
      create: vi.fn(),
      deleteById: vi.fn(),
    } as unknown as vi.Mocked<AnnotationsRepository>;
    userPlaysRepository = {
      getScriptIdForPermission: vi.fn(),
    } as unknown as vi.Mocked<UserPlaysRepository>;
    userContext = { get: () => ({ userId: 7 }) } as unknown as UserContextService;
  });

  describe("ListAnnotationsUseCase", () => {
    it("lists annotations after enforcing annotationsRead", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.listByScript.mockResolvedValue([sampleAnnotation]);
      const uc = new ListAnnotationsUseCase(
        annotationsRepository,
        userPlaysRepository,
        userContext,
      );
      const res = await uc.execute({ uri: URI, from: "play" });
      expect(userPlaysRepository.getScriptIdForPermission).toHaveBeenCalledWith({
        uri: URI,
        permission: "annotationsRead",
      });
      expect(res.isOk()).toBe(true);
      expect(res.dataOrThrow().annotations).toEqual([sampleAnnotation]);
    });

    it("propagates FORBIDDEN when the role lacks annotationsRead", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(
        Result.failure(new PlayAccessForbidden()),
      );
      const uc = new ListAnnotationsUseCase(
        annotationsRepository,
        userPlaysRepository,
        userContext,
      );
      const res = await uc.execute({ uri: URI, from: "play" });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);
      expect(annotationsRepository.listByScript).not.toHaveBeenCalled();
    });

    it("propagates NOT_FOUND for non-participants", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(
        Result.failure(new PlayNotFound(URI)),
      );
      const uc = new ListAnnotationsUseCase(
        annotationsRepository,
        userPlaysRepository,
        userContext,
      );
      const res = await uc.execute({ uri: URI, from: "play" });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(PlayNotFound);
    });
  });

  describe("CreateAnnotationUseCase", () => {
    function makeUc() {
      return new CreateAnnotationUseCase(annotationsRepository, userPlaysRepository, userContext);
    }

    it("creates a whole-line annotation (no range) with the current user as author", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.lineExists.mockResolvedValue(true);
      annotationsRepository.create.mockResolvedValue(sampleAnnotation);
      const res = await makeUc().execute({ uri: URI, from: "play", lineId: LINE_ID, text: "Note" });
      expect(userPlaysRepository.getScriptIdForPermission).toHaveBeenCalledWith({
        uri: URI,
        permission: "annotationsWrite",
      });
      expect(annotationsRepository.create).toHaveBeenCalledWith({
        scriptId: 42,
        lineId: LINE_ID,
        startChar: null,
        endChar: null,
        text: "Note",
      });
      expect(res.isOk()).toBe(true);
      expect(res.dataOrThrow().authorId).toBe(7);
      expect(res.dataOrThrow().authorName).toBe("alice");
    });

    it("creates a word-range annotation when offsets fit the line text", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.lineExists.mockResolvedValue(true);
      annotationsRepository.getSavedLineText.mockResolvedValue("Hello brave new world"); // len 20
      annotationsRepository.create.mockResolvedValue({
        ...sampleAnnotation,
        startChar: 6,
        endChar: 11,
      });
      const res = await makeUc().execute({
        uri: URI,
        from: "play",
        lineId: LINE_ID,
        text: "check this word",
        startChar: 6,
        endChar: 11,
      });
      expect(res.isOk()).toBe(true);
      expect(annotationsRepository.create).toHaveBeenCalledWith({
        scriptId: 42,
        lineId: LINE_ID,
        startChar: 6,
        endChar: 11,
        text: "check this word",
      });
    });

    it("rejects a range beyond the line text length", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.lineExists.mockResolvedValue(true);
      annotationsRepository.getSavedLineText.mockResolvedValue("short"); // len 5
      const res = await makeUc().execute({
        uri: URI,
        from: "play",
        lineId: LINE_ID,
        text: "x",
        startChar: 0,
        endChar: 99,
      });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(AnnotationRangeInvalid);
      expect(annotationsRepository.create).not.toHaveBeenCalled();
    });

    it("rejects an inverted or partial range", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.lineExists.mockResolvedValue(true);
      annotationsRepository.getSavedLineText.mockResolvedValue("hello world");
      const inverted = await makeUc().execute({
        uri: URI,
        from: "play",
        lineId: LINE_ID,
        text: "x",
        startChar: 5,
        endChar: 2,
      });
      expect(inverted.errorOrThrow()).toBeInstanceOf(AnnotationRangeInvalid);
      const partial = await makeUc().execute({
        uri: URI,
        from: "play",
        lineId: LINE_ID,
        text: "x",
        startChar: 2,
      });
      expect(partial.errorOrThrow()).toBeInstanceOf(AnnotationRangeInvalid);
    });

    it("rejects when the line does not belong to the play's script", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.lineExists.mockResolvedValue(false);
      const res = await makeUc().execute({ uri: URI, from: "play", lineId: LINE_ID, text: "x" });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(AnnotationLineNotFound);
    });

    it("propagates FORBIDDEN when the role lacks annotationsWrite", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(
        Result.failure(new PlayAccessForbidden()),
      );
      const res = await makeUc().execute({ uri: URI, from: "play", lineId: LINE_ID, text: "x" });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);
    });
  });

  describe("DeleteAnnotationUseCase", () => {
    const ANNOTATION_ID = "323e4567-e89b-42d3-a456-426614174000";

    function makeDeleteUc() {
      return new DeleteAnnotationUseCase(annotationsRepository, userPlaysRepository, userContext);
    }

    it("deletes an annotation after enforcing annotationsDelete", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.deleteById.mockResolvedValue(true);
      const res = await makeDeleteUc().execute({
        uri: URI,
        from: "play",
        annotationId: ANNOTATION_ID,
      });
      expect(userPlaysRepository.getScriptIdForPermission).toHaveBeenCalledWith({
        uri: URI,
        permission: "annotationsDelete",
      });
      expect(annotationsRepository.deleteById).toHaveBeenCalledWith(42, ANNOTATION_ID);
      expect(res.isOk()).toBe(true);
      expect(res.dataOrThrow().deleted).toBe(true);
    });

    it("returns NOT_FOUND when the annotation does not exist in this play's script", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(Result.ok(42));
      annotationsRepository.deleteById.mockResolvedValue(false);
      const res = await makeDeleteUc().execute({
        uri: URI,
        from: "play",
        annotationId: ANNOTATION_ID,
      });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(AnnotationNotFound);
    });

    it("propagates FORBIDDEN when the role lacks annotationsDelete", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(
        Result.failure(new PlayAccessForbidden()),
      );
      const res = await makeDeleteUc().execute({
        uri: URI,
        from: "play",
        annotationId: ANNOTATION_ID,
      });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);
      expect(annotationsRepository.deleteById).not.toHaveBeenCalled();
    });

    it("propagates NOT_FOUND for non-participants", async () => {
      userPlaysRepository.getScriptIdForPermission.mockResolvedValue(
        Result.failure(new PlayNotFound(URI)),
      );
      const res = await makeDeleteUc().execute({
        uri: URI,
        from: "play",
        annotationId: ANNOTATION_ID,
      });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(PlayNotFound);
    });
  });
});
