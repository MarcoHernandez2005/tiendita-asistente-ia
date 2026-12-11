{
  description = "Tiendita Asistente IA — entorno de desarrollo (backend, PWA y bot)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      # ngrok es unfree; se habilita solo para este entorno.
      forAllSystems = f: nixpkgs.lib.genAttrs systems (
        system: f (import nixpkgs {
          inherit system;
          config.allowUnfree = true;
        })
      );
    in
    {
      devShells = forAllSystems (pkgs: {
        default = pkgs.callPackage ./shell.nix { };
      });
    };
}
