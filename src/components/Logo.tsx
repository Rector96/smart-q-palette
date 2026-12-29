import logoImg from "@/assets/logo.webp";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  className?: string;
}

const Logo = ({ size = "sm", showText = false, className = "" }: LogoProps) => {
  const imgSizes = {
    sm: "h-8 w-8 sm:h-9 sm:w-9",
    md: "h-10 w-10 sm:h-12 sm:w-12",
    lg: "h-16 w-16 sm:h-20 sm:w-20",
  };

  return (
    <div className={`flex min-w-0 max-w-full items-center gap-2 ${className}`}>
      <img
        src={logoImg}
        alt={showText ? "" : "ROCKCBT"}
        width={256}
        height={256}
        decoding="async"
        className={`${imgSizes[size]} shrink-0 object-contain`}
      />
      {showText && (
        <span className={`min-w-0 truncate whitespace-nowrap font-bold tracking-tight ${size === "lg" ? "text-xl sm:text-2xl" : "text-sm sm:text-base"}`} style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
          ROCKCBT
        </span>
      )}
    </div>
  );
};

export default Logo;
