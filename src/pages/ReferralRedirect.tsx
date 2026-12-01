import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { captureReferralFromPath } from "@/lib/referral";

const ReferralRedirect = () => {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();

  useEffect(() => {
    const attribution = captureReferralFromPath(code);

    if (attribution) {
      navigate(`/auth?ref=${encodeURIComponent(attribution.code)}`, {
        replace: true,
      });
    } else {
      navigate("/auth", { replace: true });
    }
  }, [code, navigate]);

  return null;
};

export default ReferralRedirect;
