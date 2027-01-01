import { spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// A real Pi loads its own contract sources from outside the plugin. Stage the same layout:
// otherwise the test host lives inside the plugin's node_modules and Chord rejects its API files.
const source = fileURLToPath(new URL("../", import.meta.url));
const temp = await mkdtemp(join(tmpdir(), "pidea-test-"));
try {
	const cwd = join(temp, "pidea");
	await cp(source, cwd, {
		recursive: true,
		filter: (path) => !["node_modules", ".git"].some((name) => path === join(source, name)),
	});
	await symlink(join(source, "node_modules"), join(cwd, "node_modules"), "dir");
	const result = spawnSync(
		process.execPath,
		[
			"--disable-warning=ExperimentalWarning",
			"--import",
			"@earendil-works/pi-roam/v1/testing/register",
			"--test",
			"--test-timeout=120000",
			...process.argv.slice(2),
		],
		{ cwd, stdio: "inherit" },
	);
	if (result.error) throw result.error;
	process.exitCode = result.status ?? 1;
} finally {
	await rm(temp, { recursive: true, force: true });
}
