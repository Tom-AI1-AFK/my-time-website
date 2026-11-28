import { MdArrowOutward, MdCopyright } from "react-icons/md";
import "./styles/Contact.css";
import { config } from "../config";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { FormEvent, useEffect, useState } from "react";

gsap.registerPlugin(ScrollTrigger);

type EchoStatus = "idle" | "sending" | "success" | "error";

const Contact = () => {
  const [echo, setEcho] = useState("");
  const [status, setStatus] = useState<EchoStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const handleEchoSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const message = echo.trim();
    if (!message) return;

    const accessKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY;
    if (!accessKey) {
      setStatus("error");
      setErrorMessage("Echo is not configured yet (missing Web3Forms access key).");
      return;
    }

    setStatus("sending");
    setErrorMessage("");

    try {
      const response = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          access_key: accessKey,
          subject: "New echo from the capsule",
          from_name: "Echo Capsule",
          message,
          botcheck: "",
        }),
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data?.message || "Failed to send your echo.");
      }

      setStatus("success");
      setEcho("");
    } catch (error) {
      setStatus("error");
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to send your echo."
      );
    }
  };

  useEffect(() => {
    const contactTimeline = gsap.timeline({
      scrollTrigger: {
        trigger: ".contact-section",
        start: "top 80%",
        end: "bottom center",
        toggleActions: "play none none none",
      },
    });

    // Animate title from bottom
    contactTimeline.fromTo(
      ".contact-section h3",
      {
        opacity: 0,
        y: 50,
      },
      {
        opacity: 1,
        y: 0,
        duration: 0.8,
        ease: "power3.out",
      }
    );

    // Animate contact boxes with stagger from bottom
    contactTimeline.fromTo(
      ".contact-box",
      {
        opacity: 0,
        y: 50,
      },
      {
        opacity: 1,
        y: 0,
        duration: 0.6,
        stagger: 0.15,
        ease: "power3.out",
      },
      "-=0.4"
    );

    // Clean up
    return () => {
      contactTimeline.kill();
    };
  }, []);

  return (
    <div className="contact-section section-container" id="contact">
      <div className="contact-container">
        <h3 className="echo-title">Echo</h3>
        <p className="echo-intro">
          If you stumble across this capsule, leave a gentle word as a faint echo across time.
        </p>
        <form className="echo-form" onSubmit={handleEchoSubmit}>
          <input
            type="text"
            className="echo-input"
            placeholder="Leave your echo here..."
            aria-label="Echo message"
            value={echo}
            onChange={(e) => setEcho(e.target.value)}
            maxLength={500}
            disabled={status === "sending"}
            data-cursor="disable"
          />
          <button
            type="submit"
            className="echo-send"
            disabled={status === "sending" || !echo.trim()}
            data-cursor="disable"
          >
            {status === "sending" ? "Sending..." : "Send"}
          </button>
        </form>
        <p className={`echo-status echo-status-${status}`} aria-live="polite">
          {status === "success" && "Your echo has been sent. Thank you."}
          {status === "error" && errorMessage}
        </p>
        <div className="contact-flex">
          <div className="contact-box">
            <h4>Email</h4>
            <p>
              <a href={`mailto:${config.contact.email}`} data-cursor="disable">
                {config.contact.email}
              </a>
            </p>
            <h4>Location</h4>
            <p>
              <span>{config.social.location}</span>
            </p>
          </div>
          <div className="contact-box">
            <h4>Social</h4>
            <a
              href={config.contact.github}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="disable"
              className="contact-social"
            >
              Github <MdArrowOutward />
            </a>
            <a
              href={config.contact.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="disable"
              className="contact-social"
            >
              Linkedin <MdArrowOutward />
            </a>
            <a
              href={config.contact.twitter}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="disable"
              className="contact-social"
            >
              Twitter <MdArrowOutward />
            </a>
            <a
              href={config.contact.facebook}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="disable"
              className="contact-social"
            >
              Facebook <MdArrowOutward />
            </a>
            <a
              href={config.contact.instagram}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="disable"
              className="contact-social"
            >
              Instagram <MdArrowOutward />
            </a>
          </div>
          <div className="contact-box">
            <h2>
              Designed and Developed <br /> by <span>{config.developer.fullName}</span>
            </h2>
            <h5>
              <MdCopyright /> {new Date().getFullYear()}
            </h5>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Contact;
