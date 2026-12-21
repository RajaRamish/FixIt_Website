import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { useApi } from "../hooks/useApi.js";
import { api, getApiError } from "../services/api.js";
import { getId, humanize, money } from "../utils/data.js";
import { EmptyState, LoadingState, PageIntro } from "../components/Feedback.jsx";

function RecommendationCard({ recommendation, bookingNextStep }) {
  const service = recommendation?.service || {};
  const id = getId(service);
  const amount = service.price?.amount;
  const rating = service.rating?.average;
  return (
    <article className="assistant-service">
      <div className="assistant-service-heading">
        <div>
          <span className="eyebrow">MATCHED SERVICE</span>
          <h3>{service.title || "Service details"}</h3>
        </div>
        {rating != null && (
          <span className="assistant-rating" aria-label={`Rated ${rating} out of 5`}>
            <i className="bi bi-star-fill" aria-hidden="true" /> {rating}
          </span>
        )}
      </div>
      {service.category?.name && <p className="assistant-category">{service.category.name}</p>}
      {service.description && <p>{service.description}</p>}
      {recommendation.aiExplanation && (
        <p className="assistant-explanation">{recommendation.aiExplanation}</p>
      )}
      <div className="assistant-service-meta">
        {amount != null && <span>{money(amount)} · {humanize(service.price?.type)}</span>}
        {service.provider?.businessName && <span>{service.provider.businessName}</span>}
        {service.provider?.isAvailable === false && <span>Provider unavailable</span>}
      </div>
      {id ? (
        <div className="assistant-service-actions">
          <Link className="btn btn-outline-dark-blue" to={`/services/${encodeURIComponent(id)}`}>
            Review service details
          </Link>
          {bookingNextStep?.requiresCustomerConfirmation === true &&
            bookingNextStep.endpoint?.method === "POST" &&
            bookingNextStep.endpoint?.path === "/api/v1/bookings" && (
              <Link className="btn btn-primary-blue" to={`/bookings/new?serviceId=${encodeURIComponent(id)}`}>
                Start booking request
              </Link>
            )}
        </div>
      ) : (
        <p className="form-note">The service details are available, but no service link was returned.</p>
      )}
    </article>
  );
}

function AssistantMessage({ item, onRetry, retrying }) {
  return (
    <article className={`assistant-message assistant-message-${item.role}`}>
      <div className="assistant-message-label">
        {item.role === "user" ? "You" : item.aiGenerated === false ? "FixIt platform" : "FixIt Assistant"}
      </div>
      <p>{item.content}</p>
      {item.followUpQuestion && <p className="assistant-follow-up">{item.followUpQuestion}</p>}
      {item.recommendations?.length > 0 && (
        <div className="assistant-recommendations">
          <p className="assistant-suggestion-label">AI suggestions · not confirmed bookings</p>
          {item.recommendations.map((recommendation, index) => (
            <RecommendationCard
              recommendation={recommendation}
              bookingNextStep={item.bookingNextStep}
              key={getId(recommendation?.service) || `${item.content}-${index}`}
            />
          ))}
        </div>
      )}
      {item.bookingNextStep && (
        <section className="assistant-booking-guidance" aria-label="Booking guidance">
          <h4>Booking guidance</h4>
          <p>Review a service and submit your own booking request when you are ready. The assistant has not made a booking.</p>
          {Array.isArray(item.bookingNextStep.requiredFields) && (
            <p><strong>Required:</strong> {item.bookingNextStep.requiredFields.filter((field) => field !== "serviceId").map(humanize).join(", ")}</p>
          )}
          {Array.isArray(item.bookingNextStep.optionalFields) && item.bookingNextStep.optionalFields.length > 0 && (
            <p><strong>Optional:</strong> {item.bookingNextStep.optionalFields.map(humanize).join(", ")}</p>
          )}
        </section>
      )}
      {item.disclaimer && <p className="assistant-disclaimer">{item.disclaimer}</p>}
      {item.error && (
        <button className="table-action" type="button" onClick={onRetry} disabled={retrying}>
          {retrying ? "Retrying…" : "Retry"}
        </button>
      )}
    </article>
  );
}

export default function AIAssistantPage() {
  const status = useApi("/ai/status");
  const { user } = useAuth();
  const storageKey = `fixit.chat.${getId(user)}`;
  const [messages, setMessages] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      return Array.isArray(saved) ? saved.filter((item) => !item.error) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // Chat still works without browser storage.
    }
  }, [messages, storageKey]);
  const [message, setMessage] = useState("");
  const [retryRequest, setRetryRequest] = useState(null);
  const [sending, setSending] = useState(false);
  const assistantStatus = status.data?.data || {};
  const maxChars = assistantStatus.limits?.messageMaxChars || 1000;

  async function sendTurn(request, { isRetry = false } = {}) {
    setSending(true);
    setRetryRequest(request);
    if (!isRetry) {
      setMessages((current) => [...current, { role: "user", content: request.message }]);
      setMessage("");
    }
    try {
      const response = await api.post("/ai/chat", request);
      const result = response.data?.data;
      setMessages((current) => [
        ...current.filter((item) => !(item.role === "assistant" && item.error)),
        {
          role: "assistant",
          content: result?.reply || "",
          followUpQuestion: result?.followUpQuestion || null,
          recommendations: Array.isArray(result?.recommendations) ? result.recommendations : [],
          bookingNextStep: result?.bookingNextStep || null,
          disclaimer: result?.disclaimer || null,
          aiGenerated: result?.aiGenerated === true,
        },
      ]);
      setRetryRequest(null);
    } catch (requestError) {
      setMessages((current) => [
        ...current.filter((item) => !(item.role === "assistant" && item.error)),
        { role: "assistant", content: getApiError(requestError), error: true },
      ]);
    } finally {
      setSending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const content = message.trim();
    if (!content || sending || !assistantStatus.available) return;
    const history = messages
      .filter((item) => !item.error && ["user", "assistant"].includes(item.role))
      .map(({ role, content: turnContent }) => ({ role, content: turnContent }))
      .slice(-10);
    void sendTurn({ message: content, history });
  }

  const unavailableMessage = status.error
    ? getApiError(status.error)
    : assistantStatus.enabled === false
      ? "The AI Assistant is turned off right now. You can still browse services and categories."
      : assistantStatus.configured === false
        ? "The AI Assistant is not configured yet. Browse real services while it is being set up."
        : "The AI Assistant is currently unavailable. Please try again shortly.";

  return (
    <>
      <PageIntro
        eyebrow="CUSTOMER SUPPORT"
        title="FixIt Assistant"
        description="Describe the home-service problem and get grounded suggestions from current FixIt listings."
      />
      <section className="assistant-panel" aria-label="FixIt Assistant conversation">
        {status.isLoading ? (
          <LoadingState label="Checking assistant availability…" />
        ) : status.error || assistantStatus.available !== true ? (
          <div className="assistant-unavailable" role="status">
            <span className="assistant-status-icon"><i className="bi bi-chat-square-text" aria-hidden="true" /></span>
            <div>
              <h2>Assistant unavailable</h2>
              <p>{unavailableMessage}</p>
              <div className="assistant-unavailable-actions">
                <button className="btn btn-outline-dark-blue" type="button" onClick={status.mutate}>
                  Check again
                </button>
                <Link className="text-link" to="/services">Browse services</Link>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="assistant-notice">
              <i className="bi bi-info-circle" aria-hidden="true" />
              Suggestions come from available listings. The assistant cannot create or change bookings.
            </div>
            {messages.length > 0 && (
              <button className="table-action" type="button" disabled={sending} onClick={() => setMessages([])}>
                Clear chat
              </button>
            )}
            {messages.length === 0 && ["My kitchen tap is leaking", "My AC is not cooling", "A socket has stopped working"].map((text) => (
              <button className="table-action" type="button" key={text} onClick={() => setMessage(text)}>{text}</button>
            ))}
            <div className="assistant-transcript" aria-live="polite" aria-relevant="additions text">
              {messages.length === 0 ? (
                <EmptyState
                  title="What needs fixing?"
                  body="Describe what is happening, what you have tried, and your service area if it is relevant."
                />
              ) : (
                messages.map((item, index) => (
                  <AssistantMessage
                    item={item}
                    key={`${item.role}-${index}`}
                    onRetry={() => retryRequest && sendTurn(retryRequest, { isRetry: true })}
                    retrying={sending}
                  />
                ))
              )}
              {sending && <div className="assistant-thinking" role="status">FixIt Assistant is checking the request…</div>}
            </div>
            <form className="assistant-compose" onSubmit={submit}>
              <label htmlFor="assistant-message">Describe your problem</label>
              <textarea
                id="assistant-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={maxChars}
                rows={3}
                placeholder="For example: my kitchen tap is leaking under the sink"
                required
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form.requestSubmit();
                  }
                }}
              />
              <div className="assistant-compose-footer">
                <span>{message.length}/{maxChars}</span>
                <button className="btn btn-primary-blue" type="submit" disabled={sending || !message.trim()}>
                  {sending ? "Sending…" : "Ask FixIt"}
                  <i className="bi bi-arrow-up-right ms-2" aria-hidden="true" />
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </>
  );
}
