/-
Copyright (c) 2026 Lean FRO LLC. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
Author: David Thrane Christiansen
-/
import Lake

open System Lake DSL

require verso from git "https://github.com/leanprover/verso.git"@"main"
require lean_vir from git "https://github.com/leanprover/lean-vir.git" @
  "343309c7a62e9de54ebf8838d368882b7fb1f29f"

package «verso-slides» where
  version := v!"0.1.0"
  requiresModuleSystem := true

input_dir vendorAssets where
  path := "vendor"

-- Prepare the formatter's resources before the asset module embeds them.
-- The formatter cannot import this carrier library.
lean_lib VersoSlidesVendored where
  needs := #[vendorAssets, `+VersoSlides.VirPrettyM:virResourcePack]

input_dir webLibAssets where
  path := "web-lib"

lean_lib VersoSlides where
  needs := #[webLibAssets, `@subverso/«subverso-extract-mod»]

-- The demo is an ordinary source file so that hovers in its Lean code include docstrings.
lean_lib Demo where
  needs := #[`@verso/+Verso.Code.External:highlighted]
  allowNonModules := true

@[default_target] lean_exe «demo-slides» where
  root := `Main
  allowNonModules := true

lean_exe «extract-lakefile» where
  root := `ExtractLakefile
  supportInterpreter := true

@[test_driver]
lean_exe «verso-slides-test» where root := `TestMain

lean_lib TestFixtures

lean_exe «test-fixtures-build» where
  root := `TestFixtures.Build

lean_lib TestElab where
  needs := #[`@verso/+Verso.Code.External:highlighted]

lean_exe «test-fragmentize» where
  root := `Tests.Fragmentize

lean_exe «test-render» where
  root := `Tests.Render

lean_exe «test-comment-parsers» where
  root := `Tests.CommentParsers

lean_exe «test-config-validation» where
  root := `Tests.ConfigValidation

lean_exe «test-pretty» where
  root := `Tests.Pretty

lean_exe «test-vir-publication» where
  root := `Tests.VirPublication
