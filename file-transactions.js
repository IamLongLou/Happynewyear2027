import fs from "node:fs/promises";
import path from "node:path";

export async function writeJsonAtomically(filePath, value, tempFile) {
  await fs.writeFile(tempFile, JSON.stringify(value, null, 2) + "\n", {
    encoding: "utf8",
    flag: "wx",
  });
  await fs.rename(tempFile, filePath);
}

export async function withStagedFiles(directory, names, operation, removeOnErrorNames = []) {
  if (!names.length && !removeOnErrorNames.length) return operation();

  await fs.mkdir(directory, { recursive: true });
  const stageDirectory = names.length
    ? await fs.mkdtemp(path.join(directory, ".txn-"))
    : null;
  const staged = [];
  let keepStageDirectory = false;

  try {
    for (const name of names) {
      const source = path.join(directory, name);
      const backup = path.join(stageDirectory, `.${name}`);
      await fs.rename(source, backup);
      staged.push({ source, backup });
    }

    return await operation();
  } catch (error) {
    const rollbackErrors = [];
    for (const name of removeOnErrorNames) {
      try {
        await fs.rm(path.join(directory, name), { force: true });
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    for (const { source, backup } of staged.reverse()) {
      try {
        await fs.rename(backup, source);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    if (rollbackErrors.length) {
      keepStageDirectory = Boolean(stageDirectory);
      const rollbackFailure = new Error(
        stageDirectory
          ? `Không khôi phục được một số ảnh; bản sao tạm còn tại ${stageDirectory}`
          : "Không dọn được một số file tải lên khi lưu thất bại",
        { cause: error }
      );
      rollbackFailure.rollbackErrors = rollbackErrors;
      throw rollbackFailure;
    }
    throw error;
  } finally {
    if (stageDirectory && !keepStageDirectory) {
      await fs.rm(stageDirectory, { recursive: true, force: true }).catch((error) =>
        console.error("Không dọn được thư mục ảnh tạm:", error)
      );
    }
  }
}