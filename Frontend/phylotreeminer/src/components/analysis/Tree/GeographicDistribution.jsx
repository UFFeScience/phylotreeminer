import React, { useEffect, useState, useMemo, useCallback } from "react";
import { Card, Row, Col, Tag, List, Spin, Space, Button, Alert } from "antd";
import {
  getCoordinatesForCountryWithFallback,
  isValidCoordinates,
} from "./useGeocoding";
import { ExportOutlined } from "@ant-design/icons";
import { MapContainer, TileLayer, Circle, Popup, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  computeFieldCoverage,
  LOW_COVERAGE_THRESHOLD_PCT,
} from "../../../utils/metadataCoverage";
import { calcularRaio, corDosPaises, legendaDeRaio, limitesDosPaises } from "./geoBounds";

const COUNTRY_COORDINATES_CACHE = new Map();

const createLeafletIcon = () => {
  delete L.Icon.Default.prototype._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl:
      "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
    iconUrl:
      "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
    shadowUrl:
      "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
  });
};

/**
 * Enquadra o mapa nos países desenhados (S-01): sem isto o mapa abria com
 * centro e zoom fixos e países como Canadá, Camboja e Micronésia ficavam fora
 * da vista. Vive dentro do `MapContainer` para usar a instância do Leaflet.
 */
const AjustarVista = ({ limites }) => {
  const map = useMap();
  useEffect(() => {
    if (limites) map.fitBounds(limites, { padding: [24, 24], maxZoom: 6, animate: false });
  }, [map, limites]);
  return null;
};

/** Legenda do tamanho dos círculos, com as referências que há nos dados. */
const LegendaDeRaio = ({ itens }) =>
  itens.length === 0 ? null : (
    <div aria-label="Circle size legend" style={{ fontSize: 13, color: "#595959", marginTop: 8 }}>
      <strong style={{ color: "#262626" }}>Circle size</strong> grows with the number of sequences
      in the country:{" "}
      {itens.map(({ count, raioKm }, i) => (
        <span key={count}>
          {i > 0 && " · "}
          {count} {count === 1 ? "sequence" : "sequences"} = {raioKm} km radius
        </span>
      ))}
      . Radii follow the map scale, so the circles grow when you zoom in.
    </div>
  );

const getCachedCoordinates = async (country) => {
  if (COUNTRY_COORDINATES_CACHE.has(country)) {
    return COUNTRY_COORDINATES_CACHE.get(country);
  }

  const coordinates = await getCoordinatesForCountryWithFallback(country);
  COUNTRY_COORDINATES_CACHE.set(country, coordinates);
  return coordinates;
};

const clearCountryCache = (country = null) => {
  if (country) {
    COUNTRY_COORDINATES_CACHE.delete(country);
  } else {
    COUNTRY_COORDINATES_CACHE.clear();
  }
};

const useGeoDataProcessing = (sequences) => {
  const [geoData, setGeoData] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const processGeoData = async () => {
      if (!sequences || sequences.length === 0) {
        setLoading(false);
        return;
      }

      setLoading(true);
      const countries = {};
      const uniqueCountries = new Set();
      const sequencesByCountry = {};

      for (const sequence of sequences) {
        try {
          const { country, accessionId, isolate, year } = sequence;

          if (country && country !== "Unknown") {
            uniqueCountries.add(country);

            if (!sequencesByCountry[country]) {
              sequencesByCountry[country] = [];
            }

            sequencesByCountry[country].push({
              id: accessionId,
              isolate,
              collectionDate: year,
            });
          }
        } catch (error) {
          console.warn("Error processing sequence:", sequence, error);
        }
      }

      const processWithConcurrency = async (
        items,
        processor,
        concurrency = 1,
      ) => {
        const results = [];
        let index = 0;

        const processNext = async () => {
          if (index >= items.length) return;
          const currentIndex = index++;
          const item = items[currentIndex];

          try {
            const result = await processor(item);
            results[currentIndex] = result;

            await new Promise((resolve) => setTimeout(resolve, 1100));
          } catch (error) {
            results[currentIndex] = { error, country: item };
            console.warn(`Error processing country ${item}:`, error);
          }
          await processNext();
        };

        const workers = Array(Math.min(concurrency, items.length))
          .fill(null)
          .map(processNext);
        await Promise.all(workers);
        return results;
      };

      try {
        const countriesArray = Array.from(uniqueCountries);
        const coordinatesResults = await processWithConcurrency(
          countriesArray,
          async (country) => {
            const coordinates = await getCachedCoordinates(country);
            return { country, coordinates };
          },
          1,
        );

        coordinatesResults.forEach((result) => {
          if (!result.error && isValidCoordinates(result.coordinates)) {
            countries[result.country] = {
              count: sequencesByCountry[result.country].length,
              sequences: sequencesByCountry[result.country],
              coordinates: result.coordinates,
            };
          }
        });

        setGeoData(countries);
      } catch (error) {
        console.error("Error processing coordinates:", error);
      } finally {
        setLoading(false);
      }
    };

    processGeoData();
  }, [sequences]);

  const reloadCountryData = useCallback(async (country) => {
    clearCountryCache(country);
    setLoading(true);
    try {
      const coordinates = await getCachedCoordinates(country);
      setGeoData((prev) => {
        if (prev[country]) {
          return {
            ...prev,
            [country]: { ...prev[country], coordinates: coordinates },
          };
        }
        return prev;
      });
    } catch (error) {
      console.error(`Error reloading country ${country}:`, error);
    } finally {
      setLoading(false);
    }
  }, []);

  return { geoData, loading, reloadCountryData };
};

const GeographicDistribution = ({ sequences }) => {
  const [isClient, setIsClient] = useState(false);
  const { geoData, loading, reloadCountryData } =
    useGeoDataProcessing(sequences);

  const geoCoverage = useMemo(
    () => computeFieldCoverage(sequences, "country"),
    [sequences],
  );

  useEffect(() => {
    setIsClient(true);
    createLeafletIcon();
  }, []);

  const countryData = useMemo(() => {
    const data = Object.entries(geoData)
      .map(([country, data]) => ({
        country,
        count: data.count,
        coordinates: data.coordinates,
        sequences: data.sequences,
      }))
      .filter((item) => isValidCoordinates(item.coordinates));

    const maxCount =
      data.length > 0 ? Math.max(...data.map((item) => item.count)) : 0;
    // Uma cor por país, sem repetir (antes um hash módulo 15 repetia).
    const cores = corDosPaises(data.map((item) => item.country));

    return data.map((item) => ({
      ...item,
      color: cores.get(item.country),
      radius: calcularRaio(item.count, maxCount),
    }));
  }, [geoData]);

  const limites = useMemo(() => limitesDosPaises(countryData), [countryData]);
  const legendaDoRaio = useMemo(() => legendaDeRaio(countryData), [countryData]);

  if (!isClient) {
    return (
      <div
        style={{
          height: "400px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        Loading Map...
      </div>
    );
  }

  if (loading) {
    return (
      <Card
        title="Geographic Distribution of Sequences"
        style={{ marginBottom: 24 }}
      >
        <div
          style={{
            height: "400px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Spin size="large" tip="Loading geographic data..." />
        </div>
      </Card>
    );
  }

  return (
    <Card
      title="Geographical Distribution of Sequences"
      style={{ marginBottom: 24 }}
    >
      {geoCoverage.pct < LOW_COVERAGE_THRESHOLD_PCT && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Only ${geoCoverage.pct}% of sequences (${geoCoverage.known}/${geoCoverage.total}) have a geolocation in the source GenBank record`}
          description="This is a gap in the original NCBI submission, not a pipeline defect: older or historical isolates are frequently deposited without a structured geo_loc_name field. Use the NCBI and PubMed links in the Sequences Dataset table above to confirm this directly on the original record."
        />
      )}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={16}>
          <div
            style={{ height: "500px", borderRadius: "8px", overflow: "hidden" }}
          >
            <MapContainer
              center={[20, 0]}
              worldCopyJump={false}
              maxBounds={[
                [-90, -180], 
                [90, 180], 
              ]}
              maxBoundsViscosity={3.0}
              zoom={3}
              zoomDelta={0.4}
              minZoom={2} 
              maxZoom={8} 
              zoomControl={true}
              wheelDebounceTime={100} 
              wheelPxPerZoomLevel={100}
              style={{ height: "100%", width: "100%" }}
            >
              <AjustarVista limites={limites} />
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              />

              {countryData.map((country, index) => (
                <Circle
                  key={index}
                  center={country.coordinates}
                  radius={country.radius}
                  pathOptions={{
                    fillColor: country.color,
                    color: "#333",
                    weight: 2,
                    opacity: 0.8,
                    fillOpacity: 0.6,
                  }}
                >
                  <Tooltip permanent={false} direction="center" opacity={0.9}>
                    <div
                      style={{
                        textAlign: "center",
                        fontWeight: "bold",
                        fontSize: "14px",
                        color: "#333",
                      }}
                    >
                      <Space direction="vertical">
                        <span>{country.country}</span>
                        <p>{country.count} Sequences</p>
                      </Space>
                    </div>
                  </Tooltip>

                  <Popup>
                    <div style={{ minWidth: "200px" }}>
                      <h4 style={{ margin: "0 0 8px 0", color: country.color }}>
                        {country.country}
                      </h4>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          marginBottom: "12px",
                          padding: "8px",
                          backgroundColor: "#f8f9fa",
                          borderRadius: "4px",
                        }}
                      >
                        <Tag color="blue" style={{ margin: 0 }}>
                          {country.count} sequence(s)
                        </Tag>
                        <button
                          onClick={() => reloadCountryData(country.country)}
                          style={{
                            marginLeft: "8px",
                            padding: "2px 6px",
                            fontSize: "10px",
                            border: "1px solid #ddd",
                            borderRadius: "3px",
                            cursor: "pointer",
                            backgroundColor: "#f0f0f0",
                          }}
                          title="Reload coordinates"
                        >
                          ↻
                        </button>
                      </div>

                      <div style={{ maxHeight: "200px", overflowY: "auto" }}>
                        <h5 style={{ margin: "8px 0" }}>sequences:</h5>
                        {country.sequences.map((seq, idx) => (
                          <div
                            key={idx}
                            style={{
                              marginBottom: "8px",
                              padding: "6px",
                              borderLeft: `3px solid ${country.color}`,
                              backgroundColor: "#f8f9fa",
                            }}
                          >
                            <div style={{ fontSize: "12px", color: "#666" }}>
                              Isolate:{" "}
                              <i>
                                {seq.isolate === "Unknown" ? seq.isolate : "-"}
                              </i>
                            </div>
                            <div style={{ fontSize: "12px", color: "#666" }}>
                              ID: {seq.id}
                            </div>
                            <div style={{ fontSize: "12px", color: "#666" }}>
                              Date: {seq.collectionDate || "N/A"}
                            </div>
                            <div style={{ fontSize: "12px", color: "#78B2FF" }}>
                              <a
                                href={`https://www.ncbi.nlm.nih.gov/nuccore/${seq.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Button
                                  icon={<ExportOutlined />}
                                  size="small"
                                  type="link"
                                >
                                  More info
                                </Button>
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </Popup>
                </Circle>
              ))}
            </MapContainer>
          </div>
          <LegendaDeRaio itens={legendaDoRaio} />
        </Col>

        <Col xs={24} md={8}>
          <Card title="Summary by Country" size="small">
            {countryData.length > 0 ? (
              <>
              <List
                // Rolagem dentro do cartão: altura que deixa o cartão acabar na
                // base do mapa (500 px) e uma dica de que há mais itens abaixo.
                style={{ maxHeight: "400px", overflowY: "auto", paddingRight: 8 }}
                dataSource={[...countryData].sort((a, b) => b.count - a.count)}
                renderItem={(item) => (
                  <List.Item>
                    <List.Item.Meta
                      title={
                        <div style={{ display: "flex", alignItems: "center" }}>
                          <div
                            style={{
                              width: "12px",
                              height: "12px",
                              borderRadius: "50%",
                              backgroundColor: item.color,
                              marginRight: "8px",
                            }}
                          />
                          {item.country}
                        </div>
                      }
                      description={
                        <div>
                          <Tag color="blue">{item.count} sequence(s)</Tag>
                          {item.sequences.slice(0, 3).map((seq, idx) => (
                            <div
                              key={idx}
                              style={{ fontSize: "12px", marginTop: "4px" }}
                            >
                              {seq.id || seq.isolate}
                            </div>
                          ))}
                          {item.sequences.length > 3 && (
                            <div style={{ fontSize: "12px", color: "#888" }}>
                              +{item.sequences.length - 3} more...
                            </div>
                          )}
                        </div>
                      }
                    />
                  </List.Item>
                )}
              />
              <div style={{ fontSize: 12, color: "#8c8c8c", paddingTop: 8 }}>
                {countryData.length} countries; scroll the list for the rest.
              </div>
              </>
            ) : (
              <div
                style={{ textAlign: "center", padding: "20px", color: "#999" }}
              >
                No geographic data available
              </div>
            )}
          </Card>
        </Col>
      </Row>
    </Card>
  );
};

export default GeographicDistribution;
